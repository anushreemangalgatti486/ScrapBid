const express      = require('express')
const router       = express.Router()
const Transaction  = require('../models/Transaction')
const User         = require('../models/User')
const BusinessProfile = require('../models/BusinessProfile')
const AuditLog     = require('../models/AuditLog')
const { protect }  = require('../middleware/auth')
const { createNotification } = require('../utils/notifications')
const { uploadEvidence, getFileUrl } = require('../middleware/upload')
const {
  healAndReconcileTransactions,
  reconcileTransaction,
  getPlatformSettings,
} = require('../utils/transactionReconciler')

/* helper — verify the current user is party to this transaction */
function canAccess(tx, user) {
  if (user.role === 'admin') return true
  return tx.buyer.equals(user._id) || tx.seller.equals(user._id)
}

/* helper — single shared reconciler for all transaction reads */
const healPendingTransactions = healAndReconcileTransactions

// GET /api/transactions/mine
router.get('/mine', protect, async (req, res) => {
  try {
    let query = {}
    if (req.user.role === 'buyer')  query.buyer  = req.user._id
    if (req.user.role === 'seller') query.seller = req.user._id
    // admin: query stays {} → all transactions

    const txns = await Transaction.find(query)
      .sort({ createdAt: -1 })
      .populate('material', 'name category materialType grade description images unit')
      .populate('buyer',    'name businessName email')
      .populate('seller',   'name businessName email ratingAverage ratingCount')
      .populate('qualityVerification.auditTrail.performedBy', 'name businessName role')
      .select('-razorpaySignature') // never expose signature
      .lean()

    await healPendingTransactions(txns)
    res.json({ transactions: txns })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// GET /api/transactions/:id
router.get('/:id', protect, async (req, res) => {
  try {
    const tx = await Transaction.findById(req.params.id)
      .populate('material', 'name category materialType grade description images unit location')
      .populate('buyer',    'name businessName email phone')
      .populate('seller',   'name businessName email phone ratingAverage ratingCount')
      .populate('qualityVerification.auditTrail.performedBy', 'name businessName role')
      .populate('winningBid')
      .select('-razorpaySignature')
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })
    if (!canAccess(tx, req.user)) {
      return res.status(403).json({ message: 'Not authorized' })
    }
    await healPendingTransactions(tx)
    res.json({ transaction: tx })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// POST /api/transactions/:id/accept
// Seller accepts the scrap purchase order
router.post('/:id/accept', protect, async (req, res) => {
  try {
    const tx = await Transaction.findById(req.params.id)
      .populate('material', 'name')
      .populate('buyer',    'name businessName')
      .populate('seller',   'name businessName')
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })

    if (req.user.role !== 'admin' && !tx.seller._id.equals(req.user._id)) {
      return res.status(403).json({ message: 'Only the seller can accept the order' })
    }

    tx.orderStatus = 'ACCEPTED'
    await tx.save()

    await createNotification(
      tx.buyer._id,
      'order',
      `Seller ${tx.seller?.businessName || tx.seller?.name} has accepted your order for ${tx.material?.name}. You can now schedule scrap collection.`,
      { transactionId: tx._id, type: 'order_accepted' }
    )

    res.json({ message: 'Order accepted successfully', transaction: tx })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// POST /api/transactions/:id/schedule-pickup
// Schedule scrap collection date and yard address
router.post('/:id/schedule-pickup', protect, async (req, res) => {
  try {
    const { scheduledDate, pickupAddress, notes } = req.body
    const tx = await Transaction.findById(req.params.id)
      .populate('material', 'name location')
      .populate('buyer',    'name businessName')
      .populate('seller',   'name businessName')
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })

    if (!canAccess(tx, req.user)) {
      return res.status(403).json({ message: 'Not authorized' })
    }

    tx.pickupDetails = {
      scheduledDate: scheduledDate ? new Date(scheduledDate) : new Date(),
      pickupAddress: pickupAddress || tx.material?.location || 'Seller Yard',
      notes: notes || '',
    }
    tx.orderStatus = 'PICKUP_SCHEDULED'
    await tx.save()

    const otherParty = req.user._id.equals(tx.buyer._id) ? tx.seller._id : tx.buyer._id
    await createNotification(
      otherParty,
      'order',
      `Pickup scheduled for ${tx.material?.name} on ${new Date(tx.pickupDetails.scheduledDate).toLocaleDateString('en-IN')}.`,
      { transactionId: tx._id, type: 'pickup_scheduled' }
    )

    res.json({ message: 'Pickup scheduled successfully', transaction: tx })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// POST /api/transactions/:id/collect
// Scrap collected at the yard
router.post('/:id/collect', protect, async (req, res) => {
  try {
    const tx = await Transaction.findById(req.params.id)
      .populate('material', 'name')
      .populate('buyer',    'name businessName')
      .populate('seller',   'name businessName')
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })

    if (!canAccess(tx, req.user)) {
      return res.status(403).json({ message: 'Not authorized' })
    }

    tx.orderStatus = 'COLLECTED'
    if (!tx.pickupDetails) tx.pickupDetails = {}
    tx.pickupDetails.collectedAt = new Date()
    tx.pickupDetails.collectedBy = req.user._id
    await tx.save()

    await createNotification(
      tx.buyer._id,
      'order',
      `Scrap collection recorded for ${tx.material?.name}. Weighbridge verification is now open.`,
      { transactionId: tx._id, type: 'scrap_collected' }
    )
    await createNotification(
      tx.seller._id,
      'order',
      `Scrap collection recorded for ${tx.material?.name}. Please submit actual scale weight.`,
      { transactionId: tx._id, type: 'scrap_collected' }
    )

    res.json({ message: 'Scrap collection recorded. Weighment verification is now open.', transaction: tx })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// POST /api/transactions/:id/initiate
// Buyer initiates the transaction — marks as ready for advance payment
router.post('/:id/initiate', protect, async (req, res) => {
  try {
    const tx = await Transaction.findById(req.params.id)
      .populate('material', 'name')
      .populate('seller', 'name businessName')
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })
    if (!tx.buyer.equals(req.user._id)) {
      return res.status(403).json({ message: 'Only the buyer can initiate payment' })
    }

    // Allow initiation from advance_pending or payment_failed (retry)
    if (!['advance_pending', 'payment_failed'].includes(tx.paymentStatus)) {
      return res.status(400).json({ message: `Transaction is already ${tx.paymentStatus}` })
    }

    // If payment had failed before, reset to allow retry
    if (tx.paymentStatus === 'payment_failed') {
      tx.paymentStatus  = 'advance_pending'
      tx.advanceStatus  = 'pending'
    }

    await tx.save()

    // Notify seller
    await createNotification(
      tx.seller._id,
      'payment',
      `Buyer has initiated the transaction for ${tx.material?.name}. Advance payment pending.`,
      { transactionId: tx._id }
    )

    res.json({ transaction: tx })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// POST /api/transactions/:id/confirm
// Legacy confirm — now delegates to settlement confirmation
// Kept for backward compatibility with existing frontend components
router.post('/:id/confirm', protect, async (req, res) => {
  try {
    const tx = await Transaction.findById(req.params.id)
      .populate('material', 'name')
      .populate('buyer',  'name businessName')
      .populate('seller', 'name businessName')
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })
    if (!canAccess(tx, req.user)) {
      return res.status(403).json({ message: 'Not authorized' })
    }
    if (tx.paymentStatus === 'completed') {
      return res.status(400).json({ message: 'Transaction already completed' })
    }

    // Record weighment if provided (seller can do this)
    if (req.body.weighment && !isNaN(req.body.weighment) && +req.body.weighment > 0) {
      if (req.user.role !== 'admin' && !tx.seller._id.equals(req.user._id)) {
        return res.status(403).json({ message: 'Only the seller can record weighment' })
      }
      tx.finalWeighment = +req.body.weighment
      tx.finalAmount     = Math.round(tx.bidAmount * tx.finalWeighment)
      tx.remainingBalance = Math.max(0, tx.finalAmount - tx.advanceAmount)
      if (tx.paymentStatus === 'advance_paid') tx.paymentStatus = 'balance_pending'
      tx.pickupStatus = 'completed'
    }

    // Settlement confirmation
    if (req.user.role === 'buyer'  && tx.buyer._id.equals(req.user._id))  tx.confirmedByBuyer  = true
    if (req.user.role === 'seller' && tx.seller._id.equals(req.user._id)) tx.confirmedBySeller = true

    // Safety check: Cannot settle if weight verification is not confirmed
    const isWeightDisputePaused = !tx.weightVerificationStatus || tx.weightVerificationStatus !== 'weight_confirmed'
    const isQualityDisputePaused = ['dispute_open', 'seller_response_pending', 'seller_rejected', 'admin_review', 'seller_accepted'].includes(tx.qualityVerification?.status)
    if (isWeightDisputePaused) {
      return res.status(400).json({
        message: ['weight_disputed', 'admin_review'].includes(tx.weightVerificationStatus)
          ? 'Settlement is paused: Weight dispute is currently open/under review.'
          : 'Cannot confirm settlement: Final weight must be verified and confirmed by the buyer first.'
      })
    }
    if (isQualityDisputePaused) {
      return res.status(400).json({
        message: 'Settlement is paused: Quality verification dispute is currently open or under review.'
      })
    }

    // Both confirmed → complete (only after balance_pending and weight_confirmed)
    if (tx.confirmedByBuyer && tx.confirmedBySeller && tx.paymentStatus === 'balance_pending') {
      tx.paymentStatus    = 'completed'
      tx.settlementStatus = 'settled'
      tx.completedAt      = new Date()
      tx.paidAt            = new Date()

      await createNotification(tx.buyer._id, 'payment',
        `Transaction for ${tx.material?.name} completed successfully.`,
        { transactionId: tx._id })
      await createNotification(tx.seller._id, 'payment',
        `Transaction for ${tx.material?.name} completed. All settlements confirmed.`,
        { transactionId: tx._id })
    } else if (tx.confirmedByBuyer || tx.confirmedBySeller) {
      const otherParty = req.user.role === 'buyer' ? tx.seller._id : tx.buyer._id
      const confirmer  = req.user.role === 'buyer'
        ? tx.buyer?.businessName || 'Buyer'
        : tx.seller?.businessName || 'Seller'
      await createNotification(otherParty, 'transaction',
        `${confirmer} has confirmed for ${tx.material?.name}. Please confirm your side.`,
        { transactionId: tx._id })
    }

    await tx.save()
    res.json({ transaction: tx })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

/* ═══════════════════════════════════════════════════════════════════
   WEIGHT VERIFICATION & DISPUTE WORKFLOW
   ═══════════════════════════════════════════════════════════════════ */

// POST /api/transactions/:id/weight/submit
// Step 1: Seller records actual weight at pickup and uploads proof/receipt
router.post('/:id/weight/submit', protect, uploadEvidence, async (req, res) => {
  try {
    const rawWeight = req.body.weighment !== undefined ? req.body.weighment : req.body.finalWeighment
    const w = Number(rawWeight)
    if (isNaN(w) || w <= 0) {
      return res.status(400).json({ message: 'A valid positive weight is required.' })
    }

    const tx = await Transaction.findById(req.params.id)
      .populate('material', 'name unit')
      .populate('buyer',    'name businessName email')
      .populate('seller',   'name businessName email')
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })

    // Authorization: only the seller (or admin) can submit the weight
    if (req.user.role !== 'admin' && !tx.seller._id.equals(req.user._id)) {
      return res.status(403).json({ message: 'Only the seller can record and submit final weight' })
    }

    // Weight can be recorded once scrap is collected or order is active
    if (req.user.role !== 'admin' && ['COMPLETED', 'CANCELLED'].includes(tx.orderStatus)) {
      return res.status(400).json({ message: `Cannot submit weighment for an order with status ${tx.orderStatus}` })
    }

    // Prevent direct change if weight is already confirmed
    if (tx.weightVerificationStatus === 'weight_confirmed' && req.user.role !== 'admin') {
      return res.status(400).json({ message: 'Final weight is already confirmed. Revisions require admin approval.' })
    }

    // Capture original listed quantity if not already saved
    if (!tx.originalListedQuantity) {
      tx.originalListedQuantity = tx.quantity || 1
    }

    // Evidence file or string URL
    const evidenceUrl = req.file ? getFileUrl(req.file) : (req.body.evidence || tx.weighmentEvidence || null)

    tx.finalWeighment          = w
    tx.verifiedWeight          = w
    tx.weighmentEvidence       = evidenceUrl
    tx.weightSubmittedAt       = new Date()
    tx.weightSubmittedBy       = req.user._id
    tx.weightVerificationStatus = 'weight_submitted'
    tx.pickupStatus            = 'completed'
    tx.orderStatus             = 'WEIGHT_VERIFIED'

    // Calculate final amount based on actual verified weight and agreed rate per kg
    const rate = tx.ratePerKg || tx.bidAmount || 0
    tx.ratePerKg = rate
    tx.finalAmount = Math.round(rate * w)
    tx.totalAmount = tx.finalAmount
    const advancePaidAmt = tx.advancePaid ? (tx.advanceAmount || 0) : 0
    tx.remainingBalance = Math.max(0, tx.finalAmount - advancePaidAmt)
    tx.excessAdvanceReview = false
    tx.excessAdvanceAmount = 0

    // Append to audit trail
    if (!Array.isArray(tx.weightAuditTrail)) tx.weightAuditTrail = []
    tx.weightAuditTrail.push({
      action:      'weight_submitted',
      performedBy: req.user._id,
      role:        req.user.role,
      weight:      w,
      evidence:    evidenceUrl,
      notes:       req.body.notes || 'Seller submitted actual measured weight for buyer verification',
      timestamp:   new Date(),
    })

    await tx.save()

    // Real-time notification to the buyer
    await createNotification(tx.buyer._id, 'weight',
      `Seller has submitted final measured weight of ${w} ${tx.unit || 'units'} for ${tx.material?.name}. Please verify and confirm or dispute.`,
      { transactionId: tx._id, type: 'weight_submitted', weight: w }
    )

    // Notify admins
    try {
      const admins = await User.find({ role: 'admin' }).select('_id')
      for (const adm of admins) {
        await createNotification(adm._id, 'weight',
          `Weight submitted for lot ${tx.material?.name}: ${w} ${tx.unit || 'units'} by seller ${tx.seller?.businessName || tx.seller?.name}.`,
          { transactionId: tx._id, type: 'weight_submitted' }
        )
      }
    } catch {}

    res.json({
      message: 'Weight submitted successfully for buyer verification',
      transaction: tx,
    })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// POST /api/transactions/:id/weight/confirm
// Step 2A: Buyer verifies and confirms the submitted weight
router.post('/:id/weight/confirm', protect, async (req, res) => {
  try {
    const tx = await Transaction.findById(req.params.id)
      .populate('material', 'name unit')
      .populate('buyer',    'name businessName email')
      .populate('seller',   'name businessName email')
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })

    // Authorization: only the buyer (or admin) can confirm
    if (req.user.role !== 'admin' && !tx.buyer._id.equals(req.user._id)) {
      return res.status(403).json({ message: 'Only the buyer can verify and confirm the weight' })
    }

    if (tx.weightVerificationStatus === 'weight_confirmed') {
      return res.status(400).json({ message: 'Weight has already been confirmed' })
    }

    if (!['weight_submitted', 'admin_review'].includes(tx.weightVerificationStatus)) {
      return res.status(400).json({ message: `Cannot confirm weight: current status is ${tx.weightVerificationStatus}` })
    }

    const confirmedWeight = tx.finalWeighment
    if (!confirmedWeight || confirmedWeight <= 0) {
      return res.status(400).json({ message: 'Cannot confirm: no valid weight has been submitted yet' })
    }

    tx.weightConfirmedAt       = new Date()
    tx.weightConfirmedBy       = req.user._id
    tx.weightVerificationStatus = 'weight_confirmed'
    tx.verifiedWeight          = confirmedWeight
    tx.finalWeighment          = confirmedWeight

    // Order moves to PAYMENT_PENDING now that weight is locked
    tx.orderStatus   = 'PAYMENT_PENDING'
    tx.paymentStatus = 'PENDING'

    // Final financial calculations in standard Rupees
    const rate = tx.ratePerKg || tx.bidAmount || 0
    tx.ratePerKg = rate
    tx.finalAmount = Math.round(rate * confirmedWeight)
    tx.totalAmount = tx.finalAmount
    const advancePaidConfirmed = tx.advancePaid ? (tx.advanceAmount || 0) : 0
    tx.remainingBalance = Math.max(0, tx.finalAmount - advancePaidConfirmed)
    if (!tx.qualityVerification?.status || !['adjustment_approved', 'dispute_open', 'seller_response_pending', 'seller_rejected', 'admin_review', 'seller_accepted'].includes(tx.qualityVerification.status)) {
      tx.excessAdvanceReview = false
      tx.excessAdvanceAmount = 0
      tx.refund = { isRefundRequired: false, amount: 0, status: 'none' }
    }

    // Fetch seller's latest payment preferences & bank details snapshot
    try {
      const sellerId = tx.seller?._id || tx.seller
      const profile = await BusinessProfile.findOne({ user: sellerId })
      if (profile) {
        tx.sellerPaymentInfo = {
          preferredMethod:   profile.paymentPreferences?.preferredMethod || 'either',
          businessName:      profile.businessName || '',
          accountHolderName: profile.paymentPreferences?.accountHolderName || profile.authorizedPerson || '',
          upiId:             profile.paymentPreferences?.upiId || '',
          upiQrCodeUrl:      profile.paymentPreferences?.upiQrCodeUrl || '',
          bankName:          profile.paymentPreferences?.bankName || '',
          accountNumber:     profile.paymentPreferences?.accountNumber || '',
          ifscCode:          profile.paymentPreferences?.ifscCode || '',
        }
      }
    } catch {}

    // Resolve any open dispute
    if (tx.dispute && ['open', 'seller_responded', 'admin_review'].includes(tx.dispute.status)) {
      tx.dispute.status = 'resolved'
    }

    // Audit trail entry
    if (!Array.isArray(tx.weightAuditTrail)) tx.weightAuditTrail = []
    tx.weightAuditTrail.push({
      action:      'weight_confirmed',
      performedBy: req.user._id,
      role:        req.user.role,
      weight:      confirmedWeight,
      notes:       req.body.notes || 'Buyer verified and confirmed the final measured weight',
      timestamp:   new Date(),
    })

    await tx.save()
    const settings = await getPlatformSettings()
    const r = reconcileTransaction(tx, settings)

    // Notify seller
    await createNotification(tx.seller._id, 'weight',
      `Buyer confirmed final weight of ${confirmedWeight} ${tx.unit || 'units'} for ${tx.material?.name}. Scrap value: ₹${r.scrapValue.toLocaleString('en-IN')} · Seller net payout: ₹${r.sellerPayout.toLocaleString('en-IN')}. Remaining buyer balance due: ₹${r.buyerOutstandingBalance.toLocaleString('en-IN')}.`,
      { transactionId: tx._id, type: 'weight_confirmed', weight: confirmedWeight }
    )

    const txObj = tx.toObject ? tx.toObject() : tx
    txObj.reconciled = r

    res.json({
      message: 'Weight confirmed successfully. Order is now ready for payment.',
      transaction: txObj,
    })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// POST /api/transactions/:id/weight/dispute
// Step 2B: Buyer disputes the seller-submitted weight
router.post('/:id/weight/dispute', protect, uploadEvidence, async (req, res) => {
  try {
    const { reason } = req.body
    if (!reason || typeof reason !== 'string' || !reason.trim()) {
      return res.status(400).json({ message: 'A clear reason for disputing the weight is mandatory' })
    }

    const tx = await Transaction.findById(req.params.id)
      .populate('material', 'name unit')
      .populate('buyer',    'name businessName email')
      .populate('seller',   'name businessName email')
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })

    // Authorization: only the buyer can dispute
    if (req.user.role !== 'admin' && !tx.buyer._id.equals(req.user._id)) {
      return res.status(403).json({ message: 'Only the buyer can dispute the submitted weight' })
    }

    if (tx.weightVerificationStatus === 'weight_confirmed') {
      return res.status(400).json({ message: 'Cannot dispute: weight has already been confirmed' })
    }

    const evidenceUrl = req.file ? getFileUrl(req.file) : (req.body.evidence || null)

    tx.dispute = {
      isDisputed:        true,
      disputedBy:        req.user._id,
      disputedAt:        new Date(),
      reason:            reason.trim(),
      evidence:          evidenceUrl,
      sellerResponse:    null,
      sellerEvidence:    null,
      sellerRespondedAt: null,
      adminResolution:   null,
      status:            'open',
    }
    tx.weightVerificationStatus = 'weight_disputed'

    // Audit trail
    tx.weightAuditTrail.push({
      action:      'weight_disputed',
      performedBy: req.user._id,
      role:        req.user.role,
      weight:      tx.finalWeighment,
      notes:       reason.trim(),
      evidence:    evidenceUrl,
      timestamp:   new Date(),
    })

    await tx.save()

    // Notify seller
    await createNotification(tx.seller._id, 'dispute',
      `Buyer disputed submitted weight for ${tx.material?.name}. Reason: "${reason.trim()}". Please respond with evidence.`,
      { transactionId: tx._id, type: 'weight_disputed' }
    )

    // Notify admins
    try {
      const admins = await User.find({ role: 'admin' }).select('_id')
      for (const adm of admins) {
        await createNotification(adm._id, 'dispute',
          `New weight dispute raised on transaction #${String(tx._id).slice(-6).toUpperCase()} (${tx.material?.name}). Reason: "${reason.trim()}".`,
          { transactionId: tx._id, type: 'weight_disputed' }
        )
      }
    } catch {}

    res.json({
      message: 'Dispute recorded. Settlement paused pending seller response and administrative review.',
      transaction: tx,
    })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// POST /api/transactions/:id/weight/dispute/respond
// Step 3: Seller responds to dispute with rebuttal and optional evidence
router.post('/:id/weight/dispute/respond', protect, uploadEvidence, async (req, res) => {
  try {
    const { response, revisedWeight } = req.body
    if (!response || typeof response !== 'string' || !response.trim()) {
      return res.status(400).json({ message: 'A written response to the dispute is mandatory' })
    }

    const tx = await Transaction.findById(req.params.id)
      .populate('material', 'name unit')
      .populate('buyer',    'name businessName email')
      .populate('seller',   'name businessName email')
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })

    // Authorization: only the seller (or admin) can respond
    if (req.user.role !== 'admin' && !tx.seller._id.equals(req.user._id)) {
      return res.status(403).json({ message: 'Only the seller can respond to this dispute' })
    }

    if (!['weight_disputed', 'admin_review'].includes(tx.weightVerificationStatus)) {
      return res.status(400).json({ message: `Cannot respond: dispute is currently ${tx.weightVerificationStatus}` })
    }

    const evidenceUrl = req.file ? getFileUrl(req.file) : (req.body.evidence || null)

    // Optional revised weight if seller agrees to an amended figure
    if (revisedWeight !== undefined && revisedWeight !== '' && !isNaN(revisedWeight) && +revisedWeight > 0) {
      tx.finalWeighment = +revisedWeight
      tx.finalAmount = Math.round(tx.bidAmount * tx.finalWeighment)
      const verifiedAdvance = tx.advanceStatus === 'paid' ? (tx.advanceAmount || 0) : 0
      tx.remainingBalance = Math.max(0, tx.finalAmount - verifiedAdvance)
    }

    tx.dispute.sellerResponse    = response.trim()
    if (evidenceUrl) tx.dispute.sellerEvidence = evidenceUrl
    tx.dispute.sellerRespondedAt = new Date()
    tx.dispute.status            = 'seller_responded'
    tx.weightVerificationStatus = 'admin_review'

    // Audit trail
    tx.weightAuditTrail.push({
      action:      'seller_response',
      performedBy: req.user._id,
      role:        req.user.role,
      weight:      tx.finalWeighment,
      notes:       response.trim(),
      evidence:    evidenceUrl,
      timestamp:   new Date(),
    })

    await tx.save()

    // Notify buyer
    await createNotification(tx.buyer._id, 'dispute',
      `Seller has responded to the weight dispute for ${tx.material?.name}: "${response.trim()}". Administrator review in progress.`,
      { transactionId: tx._id, type: 'dispute_seller_responded' }
    )

    // Notify admins
    try {
      const admins = await User.find({ role: 'admin' }).select('_id')
      for (const adm of admins) {
        await createNotification(adm._id, 'dispute',
          `Seller responded to dispute on #${String(tx._id).slice(-6).toUpperCase()} (${tx.material?.name}). Ready for admin decision.`,
          { transactionId: tx._id, type: 'dispute_ready_for_review' }
        )
      }
    } catch {}

    res.json({
      message: 'Dispute response recorded. Under administrative review.',
      transaction: tx,
    })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// POST /api/transactions/:id/cancel (admin or buyer before advance payment)
router.post('/:id/cancel', protect, async (req, res) => {
  try {
    const tx = await Transaction.findById(req.params.id)
      .populate('material', 'name')
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })

    // Only admin or the buyer can cancel
    // After advance is paid, only admin can cancel (requires refund handling)
    const canCancel =
      req.user.role === 'admin' ||
      (tx.buyer.equals(req.user._id) && tx.paymentStatus === 'advance_pending')

    if (!canCancel) {
      return res.status(403).json({
        message: tx.paymentStatus === 'advance_paid'
          ? 'Cannot cancel after advance payment. Contact admin for refund.'
          : 'Cannot cancel this transaction'
      })
    }

    // If advance was already paid, warn about refund
    if (tx.advanceStatus === 'paid') {
      if (req.user.role !== 'admin') {
        return res.status(403).json({
          message: 'Advance payment already received. Only admin can cancel. Refund will need to be processed manually.'
        })
      }
      // Admin cancelling after advance paid — flag for manual refund
      tx.advanceStatus = 'refunded'
    }

    tx.paymentStatus = 'cancelled'
    await tx.save()

    await createNotification(tx.seller, 'transaction',
      `Transaction for ${tx.material?.name} was cancelled.`, { transactionId: tx._id })
    await createNotification(tx.buyer, 'transaction',
      `Transaction for ${tx.material?.name} was cancelled.`, { transactionId: tx._id })

    res.json({ message: 'Transaction cancelled', transaction: tx })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// GET /api/transactions/:id/receipt
// Get transaction receipt details
router.get('/:id/receipt', protect, async (req, res) => {
  try {
    const tx = await Transaction.findById(req.params.id)
      .populate('material', 'name category images unit location')
      .populate('buyer',    'name businessName email phone address')
      .populate('seller',   'name businessName email phone address')
      .populate('winningBid')
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })
    if (!canAccess(tx, req.user)) {
      return res.status(403).json({ message: 'Not authorized' })
    }

    await healPendingTransactions(tx)

    res.json({
      receiptNumber: tx.receiptNumber || `RCP-${new Date().getFullYear()}-${String(tx._id).slice(-6).toUpperCase()}`,
      orderId:       tx.orderId || `ORD-${new Date().getFullYear()}-${String(tx._id).slice(-5).toUpperCase()}`,
      transactionId: tx._id,
      date:          tx.completedAt || tx.paidAt || tx.updatedAt || new Date(),
      orderStatus:   tx.orderStatus,
      paymentStatus: tx.paymentStatus,
      paymentMethod: tx.paymentMethod,
      buyer: {
        id:           tx.buyer?._id,
        name:         tx.buyer?.name,
        businessName: tx.buyer?.businessName,
        email:        tx.buyer?.email,
        phone:        tx.buyer?.phone,
      },
      seller: {
        id:           tx.seller?._id,
        name:         tx.seller?.name,
        businessName: tx.seller?.businessName,
        email:        tx.seller?.email,
        phone:        tx.seller?.phone,
      },
      material: {
        id:       tx.material?._id,
        name:     tx.material?.name,
        category: tx.material?.category,
        unit:     tx.material?.unit || 'kg',
      },
      pricing: {
        ratePerKg:       tx.ratePerKg || tx.bidAmount,
        initialQuantity: tx.initialQuantity || tx.quantity,
        verifiedWeight:  tx.verifiedWeight || tx.finalWeighment,
        finalAmount:     tx.finalAmount,
        currency:        'INR',
      },
      paymentDetails: tx.paymentDetails,
      sellerConfirmation: tx.sellerConfirmation,
    })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

module.exports = router
