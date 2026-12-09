/**
 * payments.js — Complete ScrapBid Payment Module Redesign
 *
 * Business Model:
 *   Buyer pays seller AFTER scrap collection and actual weight verification.
 *   - Final Amount = Verified Weight * Agreed Rate per kg
 *   - Payment Methods:
 *     1. UPI: Google Pay, PhonePe, Paytm, etc. (Razorpay UPI + HMAC verification)
 *     2. Bank Transfer: IMPS, NEFT, Direct Bank Transfer (UTR recorded & verified)
 *     3. Cash: Cash paid directly to seller after physical weight verification
 *
 * Status Lifecycle:
 *   Order Status:   ORDER_PLACED → ACCEPTED → PICKUP_SCHEDULED → COLLECTED → WEIGHT_VERIFIED → PAYMENT_PENDING → COMPLETED (or CANCELLED)
 *   Payment Status: PENDING → PROCESSING → PAID (or CASH_RECEIVED) [or FAILED, REFUNDED]
 */

const express     = require('express')
const router      = express.Router()
const crypto      = require('crypto')
const Transaction = require('../models/Transaction')
const User        = require('../models/User')
const BusinessProfile = require('../models/BusinessProfile')
const AuditLog     = require('../models/AuditLog')
const { protect, restrictTo } = require('../middleware/auth')
const { createNotification } = require('../utils/notifications')
const { uploadEvidence, getFileUrl } = require('../middleware/upload')
const {
  getPlatformSettings,
  reconcileTransaction,
  healAndReconcileTransactions,
} = require('../utils/transactionReconciler')

// ── Razorpay Instance (Lazy init) ──
let _razorpay = null
function getRazorpay() {
  if (_razorpay) return _razorpay
  const Razorpay = require('razorpay')
  const keyId     = process.env.RAZORPAY_KEY_ID
  const keySecret = process.env.RAZORPAY_KEY_SECRET

  if (!keyId || !keySecret || keyId === 'rzp_test_your_key_id') {
    return null // unconfigured / placeholder
  }

  _razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret })
  return _razorpay
}

// ── Helper: Authorization Check ──
function canAccess(tx, user) {
  if (user.role === 'admin') return true
  return tx.buyer.equals(user._id) || tx.seller.equals(user._id)
}

// ── Helper: Format Currency ──
function fmtINR(amount) {
  return `₹${Number(amount || 0).toLocaleString('en-IN')}`
}

// ── Helper: Check Weight, Quality Dispute & Excess Advance Blockers for Balance Settlement ──
function getSettlementBlocker(tx, isAdvance) {
  if (isAdvance) return null
  if (tx.weightVerificationStatus !== 'weight_confirmed') {
    return 'Final scale weight must be confirmed before settling the remaining balance.'
  }
  const qStatus = tx.qualityVerification?.status
  if (['dispute_open', 'seller_response_pending', 'seller_rejected', 'admin_review', 'seller_accepted'].includes(qStatus)) {
    return 'Remaining balance settlement is paused until the open scrap quality verification dispute is resolved.'
  }
  if (tx.excessAdvanceReview && !['processed', 'credited'].includes(tx.refund?.status)) {
    return 'Advance paid exceeds the revised final amount. An explicit refund or credit settlement is required.'
  }
  return null
}

/* ═══════════════════════════════════════════════════════════════════
   1. POST /api/payments/create-order
   Initiates UPI payment via payment provider (Razorpay) for verified final amount
   ═══════════════════════════════════════════════════════════════════ */
router.post('/create-order', protect, restrictTo('buyer'), async (req, res) => {
  try {
    const { transactionId, upiApp } = req.body
    if (!transactionId) return res.status(400).json({ message: 'Transaction ID is required' })

    const tx = await Transaction.findById(transactionId)
      .populate('material', 'name category unit')
      .populate('seller',   'name businessName email phone')
      .populate('buyer',    'name businessName email phone')
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })

    if (!tx.buyer._id.equals(req.user._id)) {
      return res.status(403).json({ message: 'You can only pay for your own transactions' })
    }

    if (tx.orderStatus === 'COMPLETED' || (tx.balancePaid && (tx.paymentStatus === 'PAID' || tx.paymentStatus === 'CASH_RECEIVED'))) {
      return res.status(400).json({ message: 'This transaction is already completed and fully paid.' })
    }

    // Determine payment stage: Advance vs Remaining Balance
    const isAdvance = req.body.stage === 'advance' || (!tx.advancePaid && req.body.stage !== 'balance')

    const blocker = getSettlementBlocker(tx, isAdvance)
    if (blocker) {
      return res.status(400).json({ message: blocker })
    }

    const settings = await getPlatformSettings()
    const r = reconcileTransaction(tx, settings)

    const materialTotal = r.scrapValue
    const buyerComm = r.buyerCommission
    const buyerPayable = r.totalBuyerPayable
    const advanceAmt = r.buyerAdvanceAmount
    const remainingBal = isAdvance ? r.buyerBalanceAmount : r.buyerOutstandingBalance
    const weight = r.effectiveWeight
    const rate = r.ratePerKg

    const amountToPay = isAdvance ? advanceAmt : remainingBal

    if (amountToPay <= 0) {
      return res.status(400).json({ message: 'Payable amount is zero or already settled.' })
    }

    // Ensure financial fields are recorded cleanly
    tx.finalAmount      = materialTotal
    tx.materialTotal    = materialTotal
    tx.totalAmount      = materialTotal
    tx.buyerCommissionRate  = r.buyerCommissionRate
    tx.sellerCommissionRate = r.sellerCommissionRate
    tx.buyerCommission  = buyerComm
    tx.sellerCommission = r.sellerCommission
    tx.totalCommission  = r.totalCommission
    tx.totalBuyerPayable= buyerPayable
    tx.sellerPayout     = r.sellerPayout
    tx.advancePercentage= r.advancePercentage
    tx.advanceAmount    = advanceAmt
    tx.buyerBalanceAmount = r.buyerBalanceAmount
    tx.sellerAdvanceAmount = r.sellerAdvanceAmount
    tx.sellerBalanceAmount = r.sellerBalanceAmount
    tx.remainingBalance = r.buyerOutstandingBalance
    tx.ratePerKg        = rate
    tx.paymentMethod    = 'upi'
    tx.paymentProvider  = 'razorpay'

    // Amount in Paise (1 INR = 100 Paise)
    const amountInPaise = Math.round(amountToPay * 100)

    const rzp = getRazorpay()
    if (!rzp) {
      // In development / demo mode with unconfigured keys, create simulated order
      const simulatedOrderId = `order_sim_${Date.now()}`
      tx.paymentDetails = {
        provider: 'razorpay',
        razorpayOrderId: simulatedOrderId,
        upiApp: upiApp || 'gpay',
        isSimulated: true,
      }
      tx.paymentStatus = 'PENDING'
      await tx.save()

      return res.json({
        orderId:            simulatedOrderId,
        amount:             amountInPaise,
        amountToPayRupees:  amountToPay,
        stage:              isAdvance ? 'advance' : 'balance',
        isAdvance,
        advanceAmount:      advanceAmt,
        remainingBalance:   remainingBal,
        finalAmountRupees:  materialTotal,
        buyerCommission:    buyerComm,
        totalBuyerPayable:  buyerPayable,
        currency:           'INR',
        transactionId:      tx._id,
        keyId:              'rzp_simulated_key',
        isSimulated:        true,
        materialName:       tx.material?.name || 'Scrap Material',
        verifiedWeight:     weight,
        ratePerKg:          rate,
      })
    }

    // Create real Razorpay order
    const order = await rzp.orders.create({
      amount:   amountInPaise,
      currency: 'INR',
      receipt:  `sb_${tx._id.toString().slice(-12)}`,
      notes: {
        orderId:       tx.orderId || tx._id.toString(),
        transactionId: tx._id.toString(),
        stage:         isAdvance ? '50% Advance Payment' : 'Remaining Balance Payment',
        material:      tx.material?.name || '',
        verifiedWeight: `${weight} ${tx.unit || 'kg'}`,
        ratePerKg:     `₹${rate}`,
      },
    })

    tx.paymentDetails = {
      provider:        'razorpay',
      razorpayOrderId: order.id,
      upiApp:          upiApp || 'other',
      isSimulated:     false,
    }
    tx.paymentStatus = 'PENDING'
    await tx.save()

    res.json({
      orderId:           order.id,
      amount:            amountInPaise,
      amountToPayRupees: amountToPay,
      stage:             isAdvance ? 'advance' : 'balance',
      isAdvance,
      advanceAmount:     advanceAmt,
      remainingBalance:  remainingBal,
      finalAmountRupees: materialTotal,
      buyerCommission:   buyerComm,
      totalBuyerPayable: buyerPayable,
      currency:          'INR',
      transactionId:     tx._id,
      keyId:             process.env.RAZORPAY_KEY_ID,
      isSimulated:       false,
      materialName:      tx.material?.name || 'Scrap Material',
      verifiedWeight:    weight,
      ratePerKg:         rate,
    })
  } catch (err) {
    console.error('Create order error:', err)
    res.status(500).json({ message: 'Failed to create payment order: ' + err.message })
  }
})

/* ═══════════════════════════════════════════════════════════════════
   2. POST /api/payments/verify
   Backend verification of Razorpay HMAC SHA-256 signature
   Supports 50% Advance Payment and Remaining Balance Settlement
   ═══════════════════════════════════════════════════════════════════ */
router.post('/verify', protect, restrictTo('buyer'), async (req, res) => {
  try {
    const { transactionId, razorpayOrderId, razorpayPaymentId, razorpaySignature, isSimulated, stage } = req.body

    if (!transactionId || !razorpayOrderId || !razorpayPaymentId) {
      return res.status(400).json({ message: 'Missing payment verification fields' })
    }

    const tx = await Transaction.findById(transactionId)
      .populate('material', 'name')
      .populate('seller',   'name businessName email phone')
      .populate('buyer',    'name businessName email phone')
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })

    if (!tx.buyer._id.equals(req.user._id)) {
      return res.status(403).json({ message: 'Unauthorized' })
    }

    // Idempotency check
    if (tx.paymentStatus === 'PAID' && tx.orderStatus === 'COMPLETED') {
      return res.json({
        message: 'Payment already verified and completed',
        transaction: tx,
      })
    }

    // Verify signature
    const secret = process.env.RAZORPAY_KEY_SECRET
    const isMock = isSimulated || (process.env.NODE_ENV !== 'production' && (!secret || secret === 'your_key_secret_here'))

    if (!isMock) {
      if (!razorpaySignature) {
        return res.status(400).json({ message: 'Razorpay signature is required for verification' })
      }
      const expectedSignature = crypto
        .createHmac('sha256', secret)
        .update(`${razorpayOrderId}|${razorpayPaymentId}`)
        .digest('hex')

      if (expectedSignature !== razorpaySignature) {
        tx.paymentStatus = 'FAILED'
        await tx.save()
        return res.status(400).json({ message: 'Invalid payment signature. Verification failed.' })
      }
    }

    const isAdvancePayment = stage === 'advance' || (!tx.advancePaid && stage !== 'balance')
    const settings = await getPlatformSettings()

    if (isAdvancePayment) {
      const rAdv = reconcileTransaction(tx, settings)
      tx.advancePercentage    = rAdv.advancePercentage
      tx.advancePaid          = true
      tx.advancePaidAt        = new Date()
      tx.advancePaymentMethod = 'upi'
      tx.advanceDetails = {
        provider:             'razorpay',
        transactionReference: razorpayPaymentId,
        razorpayOrderId,
        razorpayPaymentId,
        paidAt:               new Date(),
        isSimulated:          !!isMock,
        isConfirmed:          true,
        notes:                `${rAdv.advancePercentage}% Advance paid via UPI`,
      }
      tx.orderStatus   = 'PICKUP_SCHEDULED'
      tx.paymentStatus = 'advance_paid'
      await tx.save()
      const rAfter = reconcileTransaction(tx, settings)
      const txObj = tx.toObject ? tx.toObject() : tx
      txObj.reconciled = rAfter

      await createNotification(
        tx.seller._id,
        'payment',
        `${rAfter.advancePercentage}% Advance payment of ${fmtINR(rAfter.buyerAdvanceAmount)} (Seller share: ${fmtINR(rAfter.sellerAdvanceAmount)}) verified via UPI for ${tx.material?.name}! Scrap collection is authorized.`,
        { transactionId: tx._id, type: 'advance_paid' }
      )
      await createNotification(
        tx.buyer._id,
        'payment',
        `${rAfter.advancePercentage}% Advance payment of ${fmtINR(rAfter.buyerAdvanceAmount)} verified successfully for ${tx.material?.name}. Ready for scrap collection.`,
        { transactionId: tx._id, type: 'advance_paid' }
      )

      return res.json({
        message: `${rAfter.advancePercentage}% Advance payment verified successfully. Ready for scrap pickup.`,
        transaction: txObj,
        stage: 'advance',
      })
    }

    if (tx.weightVerificationStatus !== 'weight_confirmed') {
      return res.status(400).json({ message: 'Final weight must be confirmed before completing remaining balance payment.' })
    }

    // Remaining Balance Verified (After Receiving Material)
    tx.balancePaid          = true
    tx.balancePaidAt        = new Date()
    tx.balancePaymentMethod = 'upi'
    tx.paymentStatus        = 'PAID'
    tx.orderStatus          = 'COMPLETED'
    tx.paymentMethod        = 'upi'
    tx.paymentProvider      = 'razorpay'
    tx.completedAt          = new Date()

    tx.balanceDetails = {
      provider:             'razorpay',
      transactionReference: razorpayPaymentId,
      razorpayOrderId,
      razorpayPaymentId,
      paidAt:               new Date(),
      isSimulated:          !!isMock,
      isConfirmed:          true,
      notes:                'Remaining balance settled via UPI after weighment',
    }
    tx.paymentDetails = tx.balanceDetails
    tx.sellerConfirmation = {
      isConfirmed:  true,
      confirmedBy:  tx.seller?._id || tx.seller,
      confirmedAt:  new Date(),
      receiptNotes: 'Razorpay UPI settlement verified automatically.',
    }

    await tx.save()
    const rFinal = reconcileTransaction(tx, settings)
    const txFinalObj = tx.toObject ? tx.toObject() : tx
    txFinalObj.reconciled = rFinal

    // Notify seller and buyer
    await createNotification(
      tx.seller._id,
      'payment',
      `Payment received! Buyer completed remaining UPI balance of ${fmtINR(rFinal.buyerBalanceAmount)} for ${tx.material?.name}. Seller net payout: ${fmtINR(rFinal.sellerPayout)}. Order completed.`,
      { transactionId: tx._id, type: 'payment_completed' }
    )
    await createNotification(
      tx.buyer._id,
      'payment',
      `Remaining payment of ${fmtINR(rFinal.buyerBalanceAmount)} verified successfully for ${tx.material?.name}. Total paid: ${fmtINR(rFinal.totalBuyerPayable)}.`,
      { transactionId: tx._id, type: 'payment_completed' }
    )

    res.json({
      message: 'Remaining balance payment verified successfully. Order completed.',
      transaction: txFinalObj,
      stage: 'balance',
    })
  } catch (err) {
    console.error('Verify payment error:', err)
    res.status(500).json({ message: 'Failed to verify payment: ' + err.message })
  }
})

/* ═══════════════════════════════════════════════════════════════════
   3. POST /api/payments/pay-bank-transfer
   Buyer records Bank Transfer (IMPS / NEFT / RTGS) with transaction reference
   Supports 50% Advance and Remaining Balance
   ═══════════════════════════════════════════════════════════════════ */
router.post('/pay-bank-transfer', protect, restrictTo('buyer'), uploadEvidence, async (req, res) => {
  try {
    const { transactionId, utr: rawUtr, utrNumber, transactionReference, bankName, transferType, notes, stage } = req.body
    const utr = (rawUtr || utrNumber || transactionReference || '').trim()

    if (!transactionId || !utr) {
      return res.status(400).json({ message: 'Transaction ID and UTR / Reference Number are required' })
    }

    const tx = await Transaction.findById(transactionId)
      .populate('material', 'name')
      .populate('seller',   'name businessName email phone')
      .populate('buyer',    'name businessName email phone')
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })

    if (!tx.buyer._id.equals(req.user._id)) {
      return res.status(403).json({ message: 'Unauthorized' })
    }

    if (tx.orderStatus === 'COMPLETED') {
      return res.status(400).json({ message: 'This order is already completed.' })
    }

    const evidenceUrl = req.file ? getFileUrl(req.file) : (req.body.evidence || null)
    const isAdvancePayment = stage === 'advance' || (!tx.advancePaid && stage !== 'balance')
    const settings = await getPlatformSettings()
    const rCurrent = reconcileTransaction(tx, settings)

    if (isAdvancePayment) {
      tx.advancePercentage    = rCurrent.advancePercentage
      tx.advancePaymentMethod = 'bank_transfer'
      tx.paymentStatus        = 'advance_pending'
      tx.advanceDetails = {
        provider:             'bank_imps_neft',
        transactionReference: utr.trim(),
        bankDetails: {
          bankName:     bankName?.trim() || '',
          transferType: transferType || 'IMPS',
          utr:          utr.trim(),
        },
        evidenceUrl,
        notes: notes?.trim() || `${rCurrent.advancePercentage}% Advance bank transfer`,
        paidAt: new Date(),
        isConfirmed: false,
      }
      await tx.save()
      const txObj = tx.toObject ? tx.toObject() : tx
      txObj.reconciled = reconcileTransaction(tx, settings)

      // Notify seller to check bank account and confirm advance receipt
      await createNotification(
        tx.seller._id,
        'payment',
        `Buyer transferred ${rCurrent.advancePercentage}% Advance of ${fmtINR(rCurrent.buyerAdvanceAmount)} via ${transferType || 'Bank Transfer'} (UTR: ${utr.trim()}) for ${tx.material?.name}. Please verify and confirm receipt to schedule pickup.`,
        { transactionId: tx._id, type: 'advance_recorded' }
      )

      return res.json({
        message: `${rCurrent.advancePercentage}% Advance bank transfer recorded. Seller has been notified to confirm receipt.`,
        transaction: txObj,
        stage: 'advance',
      })
    }

    const blocker = getSettlementBlocker(tx, false)
    if (blocker) {
      return res.status(400).json({ message: blocker })
    }

    // Remaining Balance Bank Transfer
    tx.paymentStatus        = 'PROCESSING'
    tx.paymentMethod        = 'bank_transfer'
    tx.paymentProvider      = 'bank_imps_neft'
    tx.balancePaymentMethod = 'bank_transfer'
    tx.balanceDetails = {
      provider:             'bank_imps_neft',
      transactionReference: utr.trim(),
      bankDetails: {
        bankName:     bankName?.trim() || '',
        transferType: transferType || 'IMPS',
        utr:          utr.trim(),
      },
      evidenceUrl,
      notes: notes?.trim() || 'Remaining balance bank transfer after weighment',
      paidAt: new Date(),
      isConfirmed: false,
    }
    tx.paymentDetails = tx.balanceDetails

    await tx.save()
    const txObj = tx.toObject ? tx.toObject() : tx
    txObj.reconciled = reconcileTransaction(tx, settings)

    // Notify seller to check their bank account and confirm remaining balance
    await createNotification(
      tx.seller._id,
      'payment',
      `Buyer transferred remaining balance of ${fmtINR(rCurrent.buyerBalanceAmount)} via ${transferType || 'Bank Transfer'} (UTR: ${utr.trim()}) for ${tx.material?.name}. Please verify your bank account and confirm receipt.`,
      { transactionId: tx._id, type: 'bank_transfer_recorded' }
    )

    res.json({
      message: 'Remaining balance bank transfer recorded. Seller has been notified to confirm receipt.',
      transaction: txObj,
      stage: 'balance',
    })
  } catch (err) {
    console.error('Bank transfer error:', err)
    res.status(500).json({ message: 'Failed to record bank transfer: ' + err.message })
  }
})

/* ═══════════════════════════════════════════════════════════════════
   4. POST /api/payments/pay-cash
   Buyer records cash payment handed over directly to seller
   Supports 50% Advance and Remaining Balance
   ═══════════════════════════════════════════════════════════════════ */
router.post('/pay-cash', protect, restrictTo('buyer'), async (req, res) => {
  try {
    const { transactionId, amountGiven, handedOverTo, notes, stage } = req.body

    if (!transactionId) return res.status(400).json({ message: 'Transaction ID is required' })

    const tx = await Transaction.findById(transactionId)
      .populate('material', 'name')
      .populate('seller',   'name businessName email phone')
      .populate('buyer',    'name businessName email phone')
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })

    if (!tx.buyer._id.equals(req.user._id)) {
      return res.status(403).json({ message: 'Unauthorized' })
    }

    if (tx.orderStatus === 'COMPLETED') {
      return res.status(400).json({ message: 'This order is already completed.' })
    }

    const isAdvancePayment = stage === 'advance' || (!tx.advancePaid && stage !== 'balance')
    const settings = await getPlatformSettings()
    const rCurrent = reconcileTransaction(tx, settings)

    if (isAdvancePayment) {
      const advanceCash = Number(amountGiven || req.body.amountHandedOver) || rCurrent.buyerAdvanceAmount || 0
      tx.advancePercentage    = rCurrent.advancePercentage
      tx.advancePaymentMethod = 'cash'
      tx.paymentStatus        = 'advance_pending'
      tx.advanceDetails = {
        provider:             'cash_in_hand',
        transactionReference: `CASH-ADV-${Date.now().toString().slice(-8)}`,
        cashDetails: {
          amountGiven:  advanceCash,
          handedOverTo: handedOverTo || tx.seller?.name || 'Seller Representative',
          notes:        notes || `${rCurrent.advancePercentage}% Cash advance deposit agreed/handed over`,
        },
        paidAt: new Date(),
        isConfirmed: false,
      }
      await tx.save()
      const txObj = tx.toObject ? tx.toObject() : tx
      txObj.reconciled = reconcileTransaction(tx, settings)

      await createNotification(
        tx.seller._id,
        'payment',
        `Buyer recorded ${rCurrent.advancePercentage}% cash advance of ${fmtINR(advanceCash)} for ${tx.material?.name}. Please confirm receipt to schedule pickup.`,
        { transactionId: tx._id, type: 'cash_advance_recorded' }
      )

      return res.json({
        message: `${rCurrent.advancePercentage}% Cash advance recorded. Seller has been notified to confirm receipt.`,
        transaction: txObj,
        stage: 'advance',
      })
    }

    const blocker = getSettlementBlocker(tx, false)
    if (blocker) {
      return res.status(400).json({ message: blocker })
    }

    // Remaining Balance Cash Handover
    const cashAmount = Number(amountGiven || req.body.amountHandedOver) || rCurrent.buyerBalanceAmount || 0

    tx.paymentStatus        = 'PROCESSING'
    tx.paymentMethod        = 'cash'
    tx.paymentProvider      = 'cash_in_hand'
    tx.balancePaymentMethod = 'cash'
    tx.balanceDetails = {
      provider:             'cash_in_hand',
      transactionReference: `CASH-BAL-${Date.now().toString().slice(-8)}`,
      cashDetails: {
        amountGiven:  cashAmount,
        handedOverTo: handedOverTo || tx.seller?.name || 'Seller Representative',
        notes:        notes || 'Cash handed over at physical scrap pickup after weighment verification',
      },
      paidAt: new Date(),
      isConfirmed: false,
    }
    tx.paymentDetails = tx.balanceDetails

    await tx.save()
    const txObj = tx.toObject ? tx.toObject() : tx
    txObj.reconciled = reconcileTransaction(tx, settings)

    // Notify seller to confirm cash received
    await createNotification(
      tx.seller._id,
      'payment',
      `Buyer recorded remaining cash payment of ${fmtINR(cashAmount)} handed over to ${handedOverTo || tx.seller?.name}. Please confirm receipt to complete order.`,
      { transactionId: tx._id, type: 'cash_payment_recorded' }
    )

    res.json({
      message: 'Remaining cash payment recorded. Seller has been notified to confirm receipt.',
      transaction: txObj,
      stage: 'balance',
    })
  } catch (err) {
    console.error('Cash payment error:', err)
    res.status(500).json({ message: 'Failed to record cash payment: ' + err.message })
  }
})

/* ═══════════════════════════════════════════════════════════════════
   5. POST /api/payments/confirm-payment
   Seller confirms receipt of 50% Advance or Remaining Balance payment
   ═══════════════════════════════════════════════════════════════════ */
router.post('/confirm-payment', protect, restrictTo('seller', 'admin'), async (req, res) => {
  try {
    const { transactionId, receiptNotes } = req.body

    if (!transactionId) return res.status(400).json({ message: 'Transaction ID is required' })

    const tx = await Transaction.findById(transactionId)
      .populate('material', 'name')
      .populate('seller',   'name businessName email phone')
      .populate('buyer',    'name businessName email phone')
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })

    if (req.user.role !== 'admin' && !tx.seller._id.equals(req.user._id)) {
      return res.status(403).json({ message: 'Only the seller can confirm payment receipt' })
    }

    const settings = await getPlatformSettings()
    const rCurrent = reconcileTransaction(tx, settings)

    if (rCurrent.isCompleted) {
      return res.status(400).json({ message: 'Payment is already confirmed and order completed.' })
    }

    const isAdvanceConfirmation = !tx.advancePaid

    if (isAdvanceConfirmation) {
      if (!tx.advanceDetails || (!tx.advanceDetails.transactionReference && !tx.advanceDetails.paidAt)) {
        return res.status(400).json({ message: 'No advance payment record submitted by buyer yet.' })
      }
      tx.advancePaid   = true
      tx.advancePaidAt = new Date()
      tx.advanceDetails.isConfirmed = true
      tx.advanceDetails.confirmedAt = new Date()
      tx.orderStatus   = 'PICKUP_SCHEDULED'
      tx.paymentStatus = 'advance_paid'
      await tx.save()
      const rAfter = reconcileTransaction(tx, settings)
      const txObj = tx.toObject ? tx.toObject() : tx
      txObj.reconciled = rAfter

      await createNotification(
        tx.buyer._id,
        'payment',
        `Seller ${tx.seller?.businessName || tx.seller?.name} confirmed receipt of your ${rAfter.advancePercentage}% Advance (${fmtINR(rAfter.buyerAdvanceAmount)}) for ${tx.material?.name}. Material pickup and collection are now authorized!`,
        { transactionId: tx._id, type: 'advance_confirmed' }
      )

      return res.json({
        message: `${rAfter.advancePercentage}% Advance payment confirmed. Order moved to Pickup Scheduled.`,
        transaction: txObj,
        stage: 'advance',
      })
    }

    if (!tx.balanceDetails || (!tx.balanceDetails.transactionReference && !tx.balanceDetails.paidAt)) {
      return res.status(400).json({ message: 'No remaining balance payment record submitted by buyer yet.' })
    }
    const balanceBlocker = getSettlementBlocker(tx, false)
    if (balanceBlocker) {
      return res.status(400).json({ message: balanceBlocker })
    }

    // Confirm Remaining Balance
    tx.balancePaid   = true
    tx.balancePaidAt = new Date()
    tx.balanceDetails.isConfirmed = true
    tx.balanceDetails.confirmedAt = new Date()

    if (tx.balancePaymentMethod === 'cash' || tx.paymentMethod === 'cash') {
      tx.paymentStatus = 'CASH_RECEIVED'
    } else {
      tx.paymentStatus = 'PAID'
    }

    tx.orderStatus = 'COMPLETED'
    tx.completedAt = new Date()

    tx.sellerConfirmation = {
      isConfirmed:  true,
      confirmedBy:  req.user._id,
      confirmedAt:  new Date(),
      receiptNotes: receiptNotes || 'Seller verified and confirmed remaining balance receipt in full.',
    }

    await tx.save()
    const rFinal = reconcileTransaction(tx, settings)
    const txFinalObj = tx.toObject ? tx.toObject() : tx
    txFinalObj.reconciled = rFinal

    // Notify buyer
    await createNotification(
      tx.buyer._id,
      'payment',
      `Payment confirmed! Seller ${tx.seller?.businessName || tx.seller?.name} confirmed receipt of remaining balance ${fmtINR(rFinal.buyerBalanceAmount)} for ${tx.material?.name}. Order completed!`,
      { transactionId: tx._id, type: 'payment_confirmed' }
    )

    res.json({
      message: 'Remaining balance payment confirmed successfully. Order is marked as completed.',
      transaction: txFinalObj,
      stage: 'balance',
    })
  } catch (err) {
    console.error('Confirm payment error:', err)
    res.status(500).json({ message: 'Failed to confirm payment: ' + err.message })
  }
})

/* ═══════════════════════════════════════════════════════════════════
   6. POST /api/payments/dispute-payment
   Seller flags dispute on bank transfer or cash (unreceived funds)
   ═══════════════════════════════════════════════════════════════════ */
router.post('/dispute-payment', protect, restrictTo('seller', 'admin'), async (req, res) => {
  try {
    const { transactionId, reason } = req.body

    if (!transactionId || !reason) {
      return res.status(400).json({ message: 'Transaction ID and dispute reason are required' })
    }

    const tx = await Transaction.findById(transactionId)
      .populate('material', 'name')
      .populate('seller',   'name businessName email phone')
      .populate('buyer',    'name businessName email phone')
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })

    if (req.user.role !== 'admin' && !tx.seller._id.equals(req.user._id)) {
      return res.status(403).json({ message: 'Only the seller can flag payment dispute' })
    }

    tx.paymentStatus = 'FAILED'
    tx.dispute = {
      isDisputed:  true,
      reason:      reason.trim(),
      disputedBy:  req.user._id,
      disputedAt:  new Date(),
      status:      'open',
    }

    await tx.save()

    // Notify buyer
    await createNotification(
      tx.buyer._id,
      'payment',
      `Payment Disputed: Seller reported an issue with payment for ${tx.material?.name}: "${reason}". Please check and retry.`,
      { transactionId: tx._id, type: 'payment_disputed' }
    )

    res.json({
      message: 'Payment dispute recorded. Buyer has been notified.',
      transaction: tx,
    })
  } catch (err) {
    console.error('Dispute payment error:', err)
    res.status(500).json({ message: 'Failed to record dispute: ' + err.message })
  }
})

/* ═══════════════════════════════════════════════════════════════════
   7. POST /api/payments/mock-pay
   Explicitly identified simulated/demo payment for local sandbox testing
   ═══════════════════════════════════════════════════════════════════ */
router.post('/mock-pay', protect, async (req, res) => {
  try {
    const { transactionId, method } = req.body
    if (!transactionId) return res.status(400).json({ message: 'Transaction ID is required' })

    const tx = await Transaction.findById(transactionId)
      .populate('material', 'name unit')
      .populate('seller',   'name businessName email phone')
      .populate('buyer',    'name businessName email phone')
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })

    const chosenMethod = ['upi', 'bank_transfer', 'cash'].includes(method) ? method : 'upi'
    const ref = `SIM-${Date.now().toString().slice(-8)}`
    const isAdvance = req.body.stage === 'advance' || (!tx.advancePaid && req.body.stage !== 'balance')
    const settings = await getPlatformSettings()
    const rCurrent = reconcileTransaction(tx, settings)

    if (isAdvance) {
      tx.advancePercentage    = rCurrent.advancePercentage
      tx.advancePaid          = true
      tx.advancePaidAt        = new Date()
      tx.advancePaymentMethod = chosenMethod
      tx.advanceDetails = {
        provider:             chosenMethod === 'cash' ? 'cash_in_hand' : chosenMethod === 'upi' ? 'razorpay' : 'bank_imps_neft',
        transactionReference: ref,
        paidAt:               new Date(),
        isSimulated:          true,
        isConfirmed:          true,
        notes:                `Simulated ${rCurrent.advancePercentage}% advance ${chosenMethod.toUpperCase()} payment for testing`,
      }
      tx.orderStatus   = 'PICKUP_SCHEDULED'
      tx.paymentStatus = 'advance_paid'
      await tx.save()
      const rAfter = reconcileTransaction(tx, settings)
      const txObj = tx.toObject ? tx.toObject() : tx
      txObj.reconciled = rAfter

      return res.json({
        message: `Simulated ${rAfter.advancePercentage}% advance ${chosenMethod.toUpperCase()} payment completed. Scrap pickup is now authorized.`,
        transaction: txObj,
        stage: 'advance',
      })
    }

    const blocker = getSettlementBlocker(tx, false)
    if (blocker) {
      return res.status(400).json({ message: blocker })
    }

    // Remaining Balance Simulated Payment
    tx.balancePaid          = true
    tx.balancePaidAt        = new Date()
    tx.balancePaymentMethod = chosenMethod
    tx.paymentMethod        = chosenMethod
    tx.paymentProvider      = chosenMethod === 'cash' ? 'cash_in_hand' : chosenMethod === 'upi' ? 'razorpay' : 'bank_imps_neft'
    tx.paymentStatus        = chosenMethod === 'cash' ? 'CASH_RECEIVED' : 'PAID'
    tx.orderStatus          = 'COMPLETED'
    tx.completedAt          = new Date()

    tx.balanceDetails = {
      provider:             tx.paymentProvider,
      transactionReference: ref,
      paidAt:               new Date(),
      isSimulated:          true, // ALWAYS explicitly marked as simulated
      isConfirmed:          true,
      notes:                `Simulated balance ${chosenMethod.toUpperCase()} payment for testing`,
    }
    tx.paymentDetails = tx.balanceDetails

    tx.sellerConfirmation = {
      isConfirmed:  true,
      confirmedBy:  tx.seller?._id || tx.seller,
      confirmedAt:  new Date(),
      receiptNotes: 'Simulated payment receipt auto-confirmed in test mode.',
    }

    await tx.save()
    const rFinal = reconcileTransaction(tx, settings)
    const txFinalObj = tx.toObject ? tx.toObject() : tx
    txFinalObj.reconciled = rFinal

    res.json({
      message: `Simulated ${chosenMethod.toUpperCase()} balance payment completed. Order marked as completed.`,
      transaction: txFinalObj,
      stage: 'balance',
    })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

/* ═══════════════════════════════════════════════════════════════════
   8. GET /api/payments/receipt/:id
   Returns comprehensive receipt details for printing/downloading
   ═══════════════════════════════════════════════════════════════════ */
router.get('/receipt/:id', protect, async (req, res) => {
  try {
    const tx = await Transaction.findById(req.params.id)
      .populate('material', 'name category unit description location')
      .populate('buyer',    'name businessName email phone address')
      .populate('seller',   'name businessName email phone address gstin')
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })

    if (!canAccess(tx, req.user)) {
      return res.status(403).json({ message: 'Unauthorized' })
    }

    await healAndReconcileTransactions(tx)
    const r = tx.reconciled || reconcileTransaction(tx, await getPlatformSettings())

    const receiptData = {
      brand: {
        name:     'ScrapBid',
        tagline:  "India's Verified B2B Scrap Marketplace",
        website:  'https://scrapbid.in',
        support:  'support@scrapbid.in',
      },
      orderId:        tx.orderId || `ORD-${tx._id.toString().slice(-8).toUpperCase()}`,
      receiptNumber:  tx.receiptNumber || `RCP-${tx._id.toString().slice(-8).toUpperCase()}`,
      transactionId:  tx._id,
      orderStatus:    r.unifiedStatus,
      paymentStatus:  r.paymentStatusNormalized,
      completedAt:    tx.completedAt || tx.updatedAt,
      reconciled:     r,

      material: {
        name:           tx.material?.name || 'Scrap Material',
        category:       tx.material?.category || 'General Scrap',
        verifiedWeight: r.effectiveWeight,
        unit:           tx.unit || 'kg',
        ratePerKg:      r.ratePerKg,
        finalAmount:    r.scrapValue,
      },

      financials: {
        originalScrapValue:       r.originalScrapValue,
        approvedQualityDeduction: r.approvedQualityDeduction,
        scrapValue:               r.scrapValue,
        buyerCommissionRate: r.buyerCommissionRate,
        buyerCommission:     r.buyerCommission,
        totalBuyerPayable:   r.totalBuyerPayable,
        sellerCommissionRate:r.sellerCommissionRate,
        sellerCommission:    r.sellerCommission,
        sellerNetPayout:     r.sellerPayout,
        totalCommission:     r.totalCommission,
        advancePercentage:   r.advancePercentage,
        buyerAdvanceAmount:  r.buyerAdvanceAmount,
        buyerBalanceAmount:  r.buyerBalanceAmount,
        sellerAdvanceAmount: r.sellerAdvanceAmount,
        sellerBalanceAmount: r.sellerBalanceAmount,
        buyerPaidTotal:      r.buyerPaidTotal,
        buyerOutstanding:    r.buyerOutstandingBalance,
        sellerReceivedTotal: r.sellerReceivedTotal,
        sellerRemaining:     r.sellerRemainingReceivable,
      },

      buyer: {
        name:         tx.buyer?.name || '',
        businessName: tx.buyer?.businessName || '',
        email:        tx.buyer?.email || '',
        phone:        tx.buyer?.phone || '',
        address:      tx.buyer?.address || '',
      },

      seller: {
        name:         tx.seller?.name || '',
        businessName: tx.seller?.businessName || '',
        email:        tx.seller?.email || '',
        phone:        tx.seller?.phone || '',
        address:      tx.seller?.address || '',
        gstin:        tx.seller?.gstin || '',
      },

      payment: {
        method:               tx.paymentMethod,
        provider:             tx.paymentProvider,
        status:               tx.paymentStatus,
        transactionReference: tx.paymentDetails?.transactionReference || tx.paymentDetails?.razorpayPaymentId || 'N/A',
        paidAt:               tx.paymentDetails?.paidAt || tx.completedAt,
        isSimulated:          !!tx.paymentDetails?.isSimulated,
      },

      sellerConfirmation: {
        isConfirmed: !!tx.sellerConfirmation?.isConfirmed,
        confirmedAt: tx.sellerConfirmation?.confirmedAt,
      },
    }

    res.json({ receipt: receiptData })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

/* ═══════════════════════════════════════════════════════════════════
   9. POST /api/payments/webhook
   Razorpay Webhook handler (Idempotent & Signature Verified)
   ═══════════════════════════════════════════════════════════════════ */
router.post('/webhook', express.raw({ type: 'application/json' }), async (req, res) => {
  try {
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET
    if (!webhookSecret) {
      return res.status(200).json({ status: 'ignored_no_secret' })
    }

    const signature = req.headers['x-razorpay-signature']
    if (!signature) {
      return res.status(400).json({ message: 'Missing signature' })
    }

    const rawBody = req.body.toString('utf8')
    const expected = crypto.createHmac('sha256', webhookSecret).update(rawBody).digest('hex')

    if (expected !== signature) {
      return res.status(400).json({ message: 'Invalid webhook signature' })
    }

    const payload = JSON.parse(rawBody)
    const event = payload.event

    if (event === 'payment.captured' || event === 'order.paid') {
      const p = payload.payload?.payment?.entity || payload.payload?.order?.entity
      const orderId = p?.order_id || p?.id

      if (orderId) {
        const tx = await Transaction.findOne({ 'paymentDetails.razorpayOrderId': orderId })
        if (tx && tx.orderStatus !== 'COMPLETED') {
          const isAdvanceWebhook = !tx.advancePaid
          if (isAdvanceWebhook) {
            tx.advancePaid          = true
            tx.advancePaidAt        = new Date()
            tx.advancePaymentMethod = 'upi'
            tx.advanceDetails = {
              provider:             'razorpay',
              transactionReference: p.id || tx.paymentDetails?.transactionReference,
              razorpayOrderId:      orderId,
              razorpayPaymentId:    p.id,
              paidAt:               new Date(),
              isConfirmed:          true,
              notes:                'Advance captured via Razorpay webhook',
            }
            tx.orderStatus   = 'PICKUP_SCHEDULED'
            tx.paymentStatus = 'advance_paid'
          } else if (
            tx.weightVerificationStatus === 'weight_confirmed' &&
            !['dispute_open', 'seller_response_pending', 'seller_rejected', 'admin_review', 'seller_accepted'].includes(tx.qualityVerification?.status)
          ) {
            tx.balancePaid          = true
            tx.balancePaidAt        = new Date()
            tx.balancePaymentMethod = 'upi'
            tx.paymentStatus        = 'PAID'
            tx.orderStatus          = 'COMPLETED'
            tx.paymentMethod        = 'upi'
            tx.paymentProvider      = 'razorpay'
            tx.completedAt          = new Date()
            tx.balanceDetails = {
              provider:             'razorpay',
              transactionReference: p.id || tx.paymentDetails?.transactionReference,
              razorpayOrderId:      orderId,
              razorpayPaymentId:    p.id,
              paidAt:               new Date(),
              isConfirmed:          true,
              notes:                'Balance captured via Razorpay webhook',
            }
            tx.paymentDetails = tx.balanceDetails
            tx.sellerConfirmation = {
              isConfirmed:  true,
              confirmedBy:  tx.seller?._id || tx.seller,
              confirmedAt:  new Date(),
              receiptNotes: 'Razorpay webhook settlement verified.',
            }
          }
          await tx.save()
        }
      }
    }

    res.json({ status: 'ok' })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

/* ═══════════════════════════════════════════════════════════════════
   10. GET /api/payments/admin/summary
   Admin metrics summary for completed scrap orders
   ═══════════════════════════════════════════════════════════════════ */
router.get('/admin/summary', protect, restrictTo('admin'), async (req, res) => {
  try {
    const txns = await Transaction.find().lean()
    await healAndReconcileTransactions(txns)

    const totalOrders = txns.length
    const completedTxns = txns.filter(t => t.reconciled?.isCompleted)
    const completedOrders = completedTxns.length
    const pendingPaymentOrders = txns.filter(t => !t.reconciled?.isCompleted && !['CANCELLED', 'DISPUTED'].includes(t.reconciled?.unifiedStatus)).length
    const disputedOrders = txns.filter(t => t.reconciled?.isWeightDisputed || t.paymentStatus === 'FAILED').length

    const totalVolumeRupees = completedTxns.reduce((sum, t) => sum + (t.reconciled?.scrapValue || 0), 0)
    const totalCommissionRupees = completedTxns.reduce((sum, t) => sum + (t.reconciled?.totalCommission || 0), 0)

    const methodStats = {
      upi:          txns.filter(t => t.paymentMethod === 'upi').length,
      bankTransfer: txns.filter(t => t.paymentMethod === 'bank_transfer').length,
      cash:         txns.filter(t => t.paymentMethod === 'cash').length,
    }

    res.json({
      totalOrders,
      completedOrders,
      pendingPaymentOrders,
      disputedOrders,
      totalVolumeRupees,
      totalCommissionRupees,
      methodStats,
    })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

/* ═══════════════════════════════════════════════════════════════════
   11. POST /api/payments/transactions/:id/process-refund
   Explicit refund or buyer credit settlement when advance paid > revised final payable
   ═══════════════════════════════════════════════════════════════════ */
router.post('/transactions/:id/process-refund', protect, restrictTo('admin', 'seller'), async (req, res) => {
  try {
    const tx = await Transaction.findById(req.params.id)
      .populate('material', 'name')
      .populate('buyer', 'name businessName email')
      .populate('seller', 'name businessName email')
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })

    if (req.user.role === 'seller' && !tx.seller._id.equals(req.user._id)) {
      return res.status(403).json({ message: 'Only the seller or admin can process this excess advance refund/credit.' })
    }

    const settings = await getPlatformSettings()
    const r = reconcileTransaction(tx, settings)
    if (r.isQualityDisputeOpen) {
      return res.status(400).json({ message: 'Resolve the open quality dispute before settling excess advance refund/credit.' })
    }
    if (r.excessAdvanceAmount <= 0) {
      return res.status(400).json({ message: 'No excess advance refund is required for this transaction.' })
    }
    if (['processed', 'credited'].includes(tx.refund?.status)) {
      return res.status(400).json({ message: 'Excess advance refund/credit has already been settled.' })
    }

    const { method = 'upi', settlementType = 'processed', reference, notes } = req.body
    const validMethod = ['upi', 'bank_transfer', 'credit_adjustment'].includes(method) ? method : 'upi'
    const validStatus = settlementType === 'credited' ? 'credited' : 'processed'

    tx.refund = {
      isRefundRequired: true,
      amount: r.excessAdvanceAmount,
      status: validStatus,
      method: validMethod,
      reference: (reference || `REF-${Date.now().toString().slice(-8)}`).trim(),
      notes: (notes || `Excess advance ₹${r.excessAdvanceAmount.toLocaleString('en-IN')} ${validStatus} via ${validMethod}`).trim(),
      processedBy: req.user._id,
      processedAt: new Date(),
    }

    tx.excessAdvanceReview = false
    if (r.isWeightConfirmed && r.buyerOutstandingBalance === 0) {
      tx.balancePaid = true
      tx.balancePaidAt = new Date()
      tx.paymentStatus = validStatus === 'processed' ? 'REFUNDED' : 'PAID'
      tx.orderStatus = 'COMPLETED'
      tx.completedAt = new Date()
      tx.sellerConfirmation = {
        isConfirmed: true,
        confirmedBy: req.user._id,
        confirmedAt: new Date(),
        receiptNotes: tx.refund.notes,
      }
    }

    await tx.save()
    await healAndReconcileTransactions(tx)

    await AuditLog.create({
      action: `excess_advance_${validStatus}`,
      performedBy: req.user._id,
      targetId: tx._id,
      targetType: 'Transaction',
      details: `Settled excess advance refund/credit of ₹${r.excessAdvanceAmount} (${validMethod})`,
      ip: req.ip,
    })

    await createNotification(
      tx.buyer._id,
      'payment',
      `Excess advance of ₹${r.excessAdvanceAmount.toLocaleString('en-IN')} for ${tx.material?.name} has been marked ${validStatus} (${validMethod.toUpperCase()}).`,
      { transactionId: tx._id, subtype: 'excess_advance_settled' }
    )

    const txObj = tx.toObject ? tx.toObject() : tx
    res.json({
      message: `Excess advance ₹${r.excessAdvanceAmount.toLocaleString('en-IN')} marked as ${validStatus}.`,
      transaction: txObj,
    })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

module.exports = router
