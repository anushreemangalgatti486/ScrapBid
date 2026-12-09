const express = require('express')
const mongoose = require('mongoose')
const router = express.Router()

const Transaction = require('../models/Transaction')
const Material = require('../models/Material')
const User = require('../models/User')
const Review = require('../models/Review')
const AuditLog = require('../models/AuditLog')
const { protect, restrictTo } = require('../middleware/auth')
const { uploadQualityImages, getFileUrl } = require('../middleware/upload')
const { createNotification } = require('../utils/notifications')
const { analyzeScrapImageComparison } = require('../utils/aiQualityCompare')
const {
  getPlatformSettings,
  paiseToRupees,
  reconcileTransaction,
  healAndReconcileTransactions,
} = require('../utils/transactionReconciler')

const ALLOWED_ISSUES = [
  'material_mismatch',
  'poorer_condition',
  'excessive_rust',
  'damaged_scrap',
  'dirt_contamination',
  'quantity_size_mismatch',
  'other',
]

const ISSUE_LABELS = {
  material_mismatch: 'Material does not match the listing',
  poorer_condition: 'Poorer condition than shown',
  excessive_rust: 'Excessive rust or corrosion',
  damaged_scrap: 'Damaged scrap',
  dirt_contamination: 'Dirt or unwanted contamination',
  quantity_size_mismatch: 'Quantity or apparent size mismatch (physical weight verification required)',
  other: 'Other quality issue',
}

const OPEN_DISPUTE_STATUSES = [
  'dispute_open',
  'seller_response_pending',
  'seller_rejected',
  'admin_review',
]

function canAccess(tx, user) {
  if (!user || !tx) return false
  if (user.role === 'admin') return true
  const buyerId = tx.buyer?._id || tx.buyer
  const sellerId = tx.seller?._id || tx.seller
  return buyerId?.toString() === user._id?.toString() || sellerId?.toString() === user._id?.toString()
}

function getEffectiveScrapTotal(tx) {
  const rate = Number(tx.ratePerKg ?? tx.bidAmount ?? 0)
  const hasWeight = Number(tx.verifiedWeight || tx.finalWeighment) > 0 &&
    Boolean(tx.weightSubmittedAt || tx.weightConfirmedAt || ['weight_submitted', 'weight_confirmed', 'weight_disputed', 'admin_review'].includes(tx.weightVerificationStatus))
  const weight = hasWeight ? Number(tx.verifiedWeight || tx.finalWeighment) : Number(tx.initialQuantity ?? tx.quantity ?? 1)
  return {
    rate,
    weight,
    hasWeight,
    originalAmount: paiseToRupees(Math.round(weight * rate * 100)),
  }
}

function ensureQualityContainer(tx) {
  if (!tx.qualityVerification) tx.qualityVerification = {}
  const qv = tx.qualityVerification
  if (!qv.status) qv.status = 'quality_check_pending'
  if (!Array.isArray(qv.actualImages)) qv.actualImages = []
  if (!Array.isArray(qv.reportedIssues)) qv.reportedIssues = []
  if (!Array.isArray(qv.auditTrail)) qv.auditTrail = []
  if (!qv.financialAdjustment) qv.financialAdjustment = {}

  const { rate, weight, originalAmount } = getEffectiveScrapTotal(tx)
  if (qv.financialAdjustment.originalWinningBid == null) {
    qv.financialAdjustment.originalWinningBid = rate
  }
  if (qv.financialAdjustment.originalTransactionAmount == null) {
    qv.financialAdjustment.originalTransactionAmount = originalAmount
  }
  if (weight > 0) {
    qv.financialAdjustment.physicalVerifiedWeight = weight
  }

  // Immutable original listing evidence snapshot (never overwritten once captured)
  if (!qv.originalListing || !qv.originalListing.imageUrl) {
    const mat = tx.material && typeof tx.material === 'object' ? tx.material : null
    const matImages = Array.isArray(mat?.images) ? mat.images.filter(Boolean) : []
    qv.originalListing = {
      imageUrl:     qv.originalListing?.imageUrl || matImages[0] || '',
      imageUrls:    qv.originalListing?.imageUrls?.length ? qv.originalListing.imageUrls : matImages,
      materialName: qv.originalListing?.materialName || mat?.name || '',
      materialType: qv.originalListing?.materialType || mat?.materialType || '',
      category:     qv.originalListing?.category || mat?.category || '',
      grade:        qv.originalListing?.grade || mat?.grade || '',
      description:  qv.originalListing?.description || mat?.description || '',
      capturedAt:   qv.originalListing?.capturedAt || tx.createdAt || new Date(),
    }
  }
  return qv
}

function collectUploadedImages(req) {
  const collected = []
  if (Array.isArray(req.files)) {
    collected.push(...req.files)
  } else if (req.files && typeof req.files === 'object') {
    if (Array.isArray(req.files.actualImage)) collected.push(...req.files.actualImage)
    if (Array.isArray(req.files.image)) collected.push(...req.files.image)
    if (Array.isArray(req.files.images)) collected.push(...req.files.images)
    if (Array.isArray(req.files.additionalImages)) collected.push(...req.files.additionalImages)
  } else if (req.file) {
    collected.push(req.file)
  }
  return collected
    .map((f) => ({
      url: getFileUrl(f),
      publicId: f.public_id || f.filename || null,
    }))
    .filter((f) => Boolean(f.url))
}

function parseIssuesInput(raw) {
  let list = raw
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (trimmed.startsWith('[')) {
      try { list = JSON.parse(trimmed) } catch { list = [trimmed] }
    } else if (trimmed.includes(',')) {
      list = trimmed.split(',').map((s) => s.trim())
    } else if (trimmed) {
      list = [trimmed]
    } else {
      list = []
    }
  }
  if (!Array.isArray(list)) return []
  return [...new Set(list.map((s) => String(s || '').trim()).filter((code) => ALLOWED_ISSUES.includes(code)))]
}

function appendQualityAudit(qv, entry) {
  if (!Array.isArray(qv.auditTrail)) qv.auditTrail = []
  qv.auditTrail.push({
    action:      entry.action,
    statusFrom:  entry.statusFrom,
    statusTo:    entry.statusTo,
    performedBy: entry.performedBy,
    role:        entry.role,
    amount:      entry.amount,
    deduction:   entry.deduction,
    notes:       entry.notes,
    timestamp:   new Date(),
  })
}

async function notifyAdmins(type, message, data) {
  try {
    const admins = await User.find({ role: 'admin', isActive: true }).select('_id')
    for (const adm of admins) {
      await createNotification(adm._id, type, message, data)
    }
  } catch (err) {
    console.error('Admin notification error:', err.message)
  }
}

async function populateTransactionForQuality(id) {
  return Transaction.findById(id)
    .populate('material', 'name category materialType grade description images unit location')
    .populate('buyer',    'name businessName email phone')
    .populate('seller',   'name businessName email phone ratingAverage ratingCount')
    .populate('qualityVerification.auditTrail.performedBy', 'name businessName role')
    .select('-razorpaySignature')
}

// ─── 1. GET /api/quality/meta ──────────────────────────────────────────────────
router.get('/meta', protect, async (req, res) => {
  const aiStatus = await analyzeScrapImageComparison({})
  res.json({
    issues: ALLOWED_ISSUES.map((code) => ({ code, label: ISSUE_LABELS[code] })),
    aiAvailable: Boolean(aiStatus.available),
    aiDisclaimer: aiStatus.disclaimer,
    aiReason: aiStatus.reason,
  })
})

// ─── 2. GET /api/quality/transaction/:transactionId ────────────────────────────
router.get('/transaction/:transactionId', protect, async (req, res) => {
  try {
    const tx = await populateTransactionForQuality(req.params.transactionId)
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })
    if (!canAccess(tx, req.user)) return res.status(403).json({ message: 'Not authorized' })

    const qv = ensureQualityContainer(tx)
    if (tx.isModified('qualityVerification')) {
      await tx.save()
    }
    await healAndReconcileTransactions(tx)

    const primaryActual = qv.actualImages?.find((img) => img.isPrimary)?.url || qv.actualImages?.[0]?.url
    const aiCheck = await analyzeScrapImageComparison({
      originalImageUrl: qv.originalListing?.imageUrl || tx.material?.images?.[0],
      actualImageUrl: primaryActual,
      materialName: qv.originalListing?.materialName || tx.material?.name,
      materialType: qv.originalListing?.materialType || tx.material?.materialType,
    })

    const txObj = tx.toObject ? tx.toObject() : tx
    res.json({
      qualityVerification: txObj.qualityVerification,
      aiComparison: aiCheck,
      reconciled: txObj.reconciled,
      transaction: txObj,
    })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// ─── 3. POST /api/quality/transaction/:transactionId/images ────────────────────
// Buyer uploads actual scrap image(s) at collection/inspection
router.post('/transaction/:transactionId/images', protect, restrictTo('buyer'), uploadQualityImages, async (req, res) => {
  try {
    const tx = await populateTransactionForQuality(req.params.transactionId)
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })
    if (!tx.buyer._id.equals(req.user._id)) {
      return res.status(403).json({ message: 'Only the winning buyer for this transaction can upload actual scrap images.' })
    }
    if (['COMPLETED', 'CANCELLED'].includes(tx.orderStatus)) {
      return res.status(400).json({ message: `Cannot upload inspection images for a ${tx.orderStatus} transaction.` })
    }

    const uploaded = collectUploadedImages(req)
    if (uploaded.length === 0) {
      return res.status(400).json({ message: 'Please select a valid JPG, PNG, or WEBP image file (max 5MB).' })
    }

    const qv = ensureQualityContainer(tx)
    const now = new Date()
    const caption = typeof req.body.caption === 'string' ? req.body.caption.trim().slice(0, 200) : ''

    const hasPrimary = qv.actualImages.some((i) => i.isPrimary)
    uploaded.forEach((file, idx) => {
      qv.actualImages.push({
        url: file.url,
        publicId: file.publicId,
        uploadedBy: req.user._id,
        uploadedAt: now,
        caption,
        isPrimary: !hasPrimary && idx === 0,
      })
    })

    qv.aiAnalysis = await analyzeScrapImageComparison({
      originalImageUrl: qv.originalListing?.imageUrl || tx.material?.images?.[0],
      actualImageUrl: qv.actualImages[0]?.url,
      materialName: qv.originalListing?.materialName || tx.material?.name,
      materialType: qv.originalListing?.materialType || tx.material?.materialType,
    })

    appendQualityAudit(qv, {
      action: 'actual_image_uploaded',
      statusFrom: qv.status,
      statusTo: qv.status,
      performedBy: req.user._id,
      role: 'buyer',
      notes: `Buyer uploaded ${uploaded.length} actual scrap photo(s) for quality inspection`,
    })

    await tx.save()
    await healAndReconcileTransactions(tx)

    const txObj = tx.toObject ? tx.toObject() : tx
    res.status(201).json({
      message: `${uploaded.length} actual scrap photo(s) uploaded and saved for comparison.`,
      qualityVerification: txObj.qualityVerification,
      transaction: txObj,
    })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// ─── 4. POST /api/quality/transaction/:transactionId/verify-ok ─────────────────
// Buyer confirms scrap matches listing — no issue reported
router.post('/transaction/:transactionId/verify-ok', protect, restrictTo('buyer'), async (req, res) => {
  try {
    const tx = await populateTransactionForQuality(req.params.transactionId)
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })
    if (!tx.buyer._id.equals(req.user._id)) {
      return res.status(403).json({ message: 'Only the buyer can mark quality as verified.' })
    }
    if (['COMPLETED', 'CANCELLED'].includes(tx.orderStatus)) {
      return res.status(400).json({ message: `Transaction is already ${tx.orderStatus}.` })
    }

    const qv = ensureQualityContainer(tx)
    if (OPEN_DISPUTE_STATUSES.includes(qv.status)) {
      return res.status(400).json({ message: 'Cannot confirm quality while an issue dispute is open.' })
    }

    const statusFrom = qv.status
    qv.status = 'quality_verified'
    qv.verifiedNoIssueBy = req.user._id
    qv.verifiedNoIssueAt = new Date()

    appendQualityAudit(qv, {
      action: 'quality_verified_no_issue',
      statusFrom,
      statusTo: 'quality_verified',
      performedBy: req.user._id,
      role: 'buyer',
      notes: req.body.notes?.trim() || 'Buyer compared scrap and verified quality matches listing.',
    })

    await tx.save()
    await healAndReconcileTransactions(tx)

    await createNotification(
      tx.seller._id,
      'quality',
      `Buyer ${tx.buyer?.businessName || tx.buyer?.name} verified scrap quality for ${tx.material?.name}. No quality issues reported.`,
      { transactionId: tx._id, subtype: 'quality_verified' }
    )

    const txObj = tx.toObject ? tx.toObject() : tx
    res.json({
      message: 'Scrap quality verified. Normal transaction settlement continues.',
      qualityVerification: txObj.qualityVerification,
      transaction: txObj,
    })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// ─── 5. POST /api/quality/transaction/:transactionId/report ────────────────────
// Buyer reports a quality issue & optionally uploads evidence image(s)
router.post('/transaction/:transactionId/report', protect, restrictTo('buyer'), uploadQualityImages, async (req, res) => {
  try {
    const tx = await populateTransactionForQuality(req.params.transactionId)
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })
    if (!tx.buyer._id.equals(req.user._id)) {
      return res.status(403).json({ message: 'Only the buyer can submit a quality discrepancy report.' })
    }
    if (['COMPLETED', 'CANCELLED'].includes(tx.orderStatus)) {
      return res.status(400).json({ message: `Cannot report a quality issue for a ${tx.orderStatus} transaction.` })
    }

    const qv = ensureQualityContainer(tx)
    if (qv.status === 'adjustment_approved') {
      return res.status(400).json({ message: 'A quality price adjustment has already been finalized for this transaction.' })
    }

    const issues = parseIssuesInput(req.body.reportedIssues)
    if (issues.length === 0) {
      return res.status(400).json({ message: 'Select at least one quality issue category.' })
    }

    const buyerComments = typeof req.body.buyerComments === 'string' ? req.body.buyerComments.trim() : ''
    if (issues.includes('other') && buyerComments.length < 5) {
      return res.status(400).json({ message: 'Please provide comments describing the quality issue (minimum 5 characters).' })
    }

    const uploaded = collectUploadedImages(req)
    const now = new Date()
    if (uploaded.length > 0) {
      const hasPrimary = qv.actualImages.some((i) => i.isPrimary)
      uploaded.forEach((file, idx) => {
        qv.actualImages.push({
          url: file.url,
          publicId: file.publicId,
          uploadedBy: req.user._id,
          uploadedAt: now,
          caption: 'Evidence submitted with quality issue report',
          isPrimary: !hasPrimary && idx === 0,
        })
      })
    }

    if (qv.actualImages.length === 0) {
      return res.status(400).json({ message: 'Please capture or upload an actual scrap photo before submitting a quality issue report.' })
    }

    const { rate, weight, originalAmount } = getEffectiveScrapTotal(tx)
    let requestedDeduction = 0
    if (req.body.requestedDeduction !== undefined && String(req.body.requestedDeduction).trim() !== '') {
      const parsed = Number(req.body.requestedDeduction)
      if (!Number.isFinite(parsed) || parsed < 0) {
        return res.status(400).json({ message: 'Requested price deduction must be a non-negative number.' })
      }
      if (parsed > originalAmount) {
        return res.status(400).json({ message: `Requested deduction cannot exceed original transaction amount (₹${originalAmount.toLocaleString('en-IN')}).` })
      }
      requestedDeduction = Math.round(parsed)
    }

    const statusFrom = qv.status
    qv.reportedIssues = issues
    qv.buyerComments = buyerComments
    qv.reportedBy = req.user._id
    qv.reportedAt = now
    qv.sellerResponse = {
      action: 'none',
      explanation: '',
      proposedDeduction: 0,
      proposedFinalAmount: undefined,
    }
    qv.buyerProposalResponse = { action: 'none', notes: '' }
    qv.status = 'seller_response_pending'

    qv.financialAdjustment.originalWinningBid = rate
    qv.financialAdjustment.originalTransactionAmount = originalAmount
    qv.financialAdjustment.physicalVerifiedWeight = weight
    qv.financialAdjustment.requestedDeduction = requestedDeduction
    qv.financialAdjustment.deductionReason = buyerComments || issues.map((c) => ISSUE_LABELS[c]).join('; ')

    qv.aiAnalysis = await analyzeScrapImageComparison({
      originalImageUrl: qv.originalListing?.imageUrl || tx.material?.images?.[0],
      actualImageUrl: qv.actualImages[0]?.url,
      materialName: qv.originalListing?.materialName || tx.material?.name,
      materialType: qv.originalListing?.materialType || tx.material?.materialType,
    })

    appendQualityAudit(qv, {
      action: 'quality_issue_reported',
      statusFrom,
      statusTo: 'seller_response_pending',
      performedBy: req.user._id,
      role: 'buyer',
      amount: originalAmount,
      deduction: requestedDeduction,
      notes: `Issues: ${issues.map((c) => ISSUE_LABELS[c] || c).join(', ')}${buyerComments ? ` | Notes: ${buyerComments}` : ''}`,
    })

    await tx.save()
    await healAndReconcileTransactions(tx)

    await createNotification(
      tx.seller._id,
      'quality',
      `Quality Issue Reported: Buyer flagged ${issues.map((c) => ISSUE_LABELS[c]).join(', ')} for ${tx.material?.name}.${requestedDeduction > 0 ? ` Requested deduction: ₹${requestedDeduction.toLocaleString('en-IN')}.` : ''} Please respond.`,
      { transactionId: tx._id, subtype: 'quality_issue_reported', requestedDeduction }
    )

    await notifyAdmins(
      'quality',
      `Quality dispute opened on #${String(tx.orderId || tx._id).slice(-8)} (${tx.material?.name}). Waiting for seller response.`,
      { transactionId: tx._id, subtype: 'quality_dispute_opened' }
    )

    const txObj = tx.toObject ? tx.toObject() : tx
    res.status(201).json({
      message: 'Quality issue report submitted. Seller has been notified and balance settlement is paused until resolved.',
      qualityVerification: txObj.qualityVerification,
      transaction: txObj,
    })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// ─── 6. POST /api/quality/transaction/:transactionId/seller-respond ────────────
// Seller responds: accept, reject with explanation, or propose revised final amount
router.post('/transaction/:transactionId/seller-respond', protect, restrictTo('seller'), async (req, res) => {
  try {
    const tx = await populateTransactionForQuality(req.params.transactionId)
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })
    if (!tx.seller._id.equals(req.user._id)) {
      return res.status(403).json({ message: 'Only the seller for this lot can respond to the quality issue.' })
    }
    if (['COMPLETED', 'CANCELLED'].includes(tx.orderStatus)) {
      return res.status(400).json({ message: `Transaction is already ${tx.orderStatus}.` })
    }

    const qv = ensureQualityContainer(tx)
    if (!['dispute_open', 'seller_response_pending', 'seller_rejected'].includes(qv.status)) {
      return res.status(400).json({ message: `Seller cannot respond while quality status is ${qv.status}.` })
    }

    const { action } = req.body
    if (!['accept', 'reject', 'propose_adjustment'].includes(action)) {
      return res.status(400).json({ message: 'Action must be accept, reject, or propose_adjustment.' })
    }

    const explanation = typeof req.body.explanation === 'string' ? req.body.explanation.trim() : ''
    if ((action === 'reject' || action === 'propose_adjustment') && explanation.length < 5) {
      return res.status(400).json({ message: 'Please provide a clear explanation (minimum 5 characters).' })
    }

    const { originalAmount, weight, rate } = getEffectiveScrapTotal(tx)
    const now = new Date()
    const statusFrom = qv.status

    qv.financialAdjustment.originalWinningBid = rate
    qv.financialAdjustment.originalTransactionAmount = originalAmount
    qv.financialAdjustment.physicalVerifiedWeight = weight

    if (action === 'accept') {
      const requested = Number(qv.financialAdjustment?.requestedDeduction || 0)
      let agreedDeduction = requested

      if (req.body.proposedDeduction !== undefined && String(req.body.proposedDeduction).trim() !== '') {
        agreedDeduction = Number(req.body.proposedDeduction)
      }
      if (!Number.isFinite(agreedDeduction) || agreedDeduction < 0 || agreedDeduction > originalAmount) {
        return res.status(400).json({ message: `Deduction must be between ₹0 and ₹${originalAmount.toLocaleString('en-IN')}.` })
      }
      agreedDeduction = Math.round(agreedDeduction)
      const finalAmt = Math.max(0, originalAmount - agreedDeduction)

      qv.sellerResponse = {
        action: 'accepted',
        explanation: explanation || 'Seller accepted the reported quality issue.',
        proposedDeduction: agreedDeduction,
        proposedFinalAmount: finalAmt,
        respondedBy: req.user._id,
        respondedAt: now,
      }

      // If buyer requested a deduction and seller accepted that exact amount (or seller accepts no-deduction claim),
      // finalize mutually only when both sides align; otherwise ask buyer to confirm seller's figure.
      if (agreedDeduction === requested) {
        qv.status = 'adjustment_approved'
        qv.financialAdjustment.approvedDeduction = agreedDeduction
        qv.financialAdjustment.approvedFinalAmount = finalAmt
        qv.financialAdjustment.approvalMethod = 'buyer_seller_agreed'
        qv.financialAdjustment.approvedBy = req.user._id
        qv.financialAdjustment.approvedAt = now
        qv.financialAdjustment.deductionReason = qv.buyerComments || qv.sellerResponse.explanation

        appendQualityAudit(qv, {
          action: 'seller_accepted_and_approved',
          statusFrom,
          statusTo: 'adjustment_approved',
          performedBy: req.user._id,
          role: 'seller',
          amount: finalAmt,
          deduction: agreedDeduction,
          notes: qv.sellerResponse.explanation,
        })
      } else {
        qv.status = 'seller_accepted'
        qv.financialAdjustment.proposedDeduction = agreedDeduction
        appendQualityAudit(qv, {
          action: 'seller_accepted_proposed_amount',
          statusFrom,
          statusTo: 'seller_accepted',
          performedBy: req.user._id,
          role: 'seller',
          amount: finalAmt,
          deduction: agreedDeduction,
          notes: qv.sellerResponse.explanation,
        })
      }
    } else if (action === 'propose_adjustment') {
      let proposedDeduction
      if (req.body.proposedFinalAmount !== undefined && String(req.body.proposedFinalAmount).trim() !== '') {
        const finalAmtInput = Number(req.body.proposedFinalAmount)
        if (!Number.isFinite(finalAmtInput) || finalAmtInput < 0 || finalAmtInput > originalAmount) {
          return res.status(400).json({ message: `Proposed final amount must be between ₹0 and ₹${originalAmount.toLocaleString('en-IN')}.` })
        }
        proposedDeduction = Math.round(originalAmount - finalAmtInput)
      } else {
        proposedDeduction = Number(req.body.proposedDeduction)
        if (!Number.isFinite(proposedDeduction) || proposedDeduction < 0 || proposedDeduction > originalAmount) {
          return res.status(400).json({ message: `Proposed deduction must be between ₹0 and ₹${originalAmount.toLocaleString('en-IN')}.` })
        }
        proposedDeduction = Math.round(proposedDeduction)
      }

      const proposedFinalAmount = Math.max(0, originalAmount - proposedDeduction)
      qv.sellerResponse = {
        action: 'proposed_adjustment',
        explanation,
        proposedDeduction,
        proposedFinalAmount,
        respondedBy: req.user._id,
        respondedAt: now,
      }
      qv.buyerProposalResponse = { action: 'none', notes: '' }
      qv.financialAdjustment.proposedDeduction = proposedDeduction
      qv.status = 'seller_accepted'

      appendQualityAudit(qv, {
        action: 'seller_proposed_adjustment',
        statusFrom,
        statusTo: 'seller_accepted',
        performedBy: req.user._id,
        role: 'seller',
        amount: proposedFinalAmount,
        deduction: proposedDeduction,
        notes: explanation,
      })
    } else {
      qv.sellerResponse = {
        action: 'rejected',
        explanation,
        proposedDeduction: 0,
        proposedFinalAmount: originalAmount,
        respondedBy: req.user._id,
        respondedAt: now,
      }
      qv.status = 'seller_rejected'

      appendQualityAudit(qv, {
        action: 'seller_rejected_issue',
        statusFrom,
        statusTo: 'seller_rejected',
        performedBy: req.user._id,
        role: 'seller',
        amount: originalAmount,
        deduction: 0,
        notes: explanation,
      })
    }

    await tx.save()
    await healAndReconcileTransactions(tx)

    const buyerMsg =
      qv.status === 'adjustment_approved'
        ? `Seller accepted your quality report for ${tx.material?.name}. Revised scrap amount: ₹${qv.financialAdjustment.approvedFinalAmount.toLocaleString('en-IN')} (Deduction: ₹${qv.financialAdjustment.approvedDeduction.toLocaleString('en-IN')}).`
        : action === 'reject'
          ? `Seller rejected the quality issue for ${tx.material?.name}: "${explanation}". You may escalate to Admin if you disagree.`
          : `Seller proposed a revised transaction amount of ₹${qv.sellerResponse.proposedFinalAmount.toLocaleString('en-IN')} (Deduction: ₹${qv.sellerResponse.proposedDeduction.toLocaleString('en-IN')}) for ${tx.material?.name}. Please review and respond.`

    await createNotification(
      tx.buyer._id,
      'quality',
      buyerMsg,
      { transactionId: tx._id, subtype: `seller_${action}`, status: qv.status }
    )

    if (qv.status === 'adjustment_approved') {
      await createNotification(
        tx.buyer._id,
        'payment',
        `Transaction #${tx.orderId || String(tx._id).slice(-6)} is ready for final balance/refund settlement.`,
        { transactionId: tx._id, subtype: 'settlement_ready' }
      )
    }

    const txObj = tx.toObject ? tx.toObject() : tx
    res.json({
      message:
        qv.status === 'adjustment_approved'
          ? 'Price adjustment agreed by both parties and finalized.'
          : action === 'reject'
            ? 'Quality issue rejection recorded and buyer notified.'
            : 'Revised final amount proposal sent to buyer for approval.',
      qualityVerification: txObj.qualityVerification,
      transaction: txObj,
    })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// ─── 7. POST /api/quality/transaction/:transactionId/buyer-respond-proposal ────
// Buyer agrees to or rejects Seller's proposed revised final amount
router.post('/transaction/:transactionId/buyer-respond-proposal', protect, restrictTo('buyer'), async (req, res) => {
  try {
    const tx = await populateTransactionForQuality(req.params.transactionId)
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })
    if (!tx.buyer._id.equals(req.user._id)) {
      return res.status(403).json({ message: 'Only the buyer can accept or reject the proposed price adjustment.' })
    }

    const qv = ensureQualityContainer(tx)
    if (qv.status !== 'seller_accepted' || qv.sellerResponse?.proposedFinalAmount == null) {
      return res.status(400).json({ message: 'There is no pending seller price proposal to respond to.' })
    }

    const { decision, notes } = req.body
    if (!['accept', 'reject'].includes(decision)) {
      return res.status(400).json({ message: 'Decision must be accept or reject.' })
    }

    const { originalAmount, weight, rate } = getEffectiveScrapTotal(tx)
    const now = new Date()
    const statusFrom = qv.status

    if (decision === 'accept') {
      const agreedDeduction = Math.max(0, Math.min(originalAmount, Math.round(Number(qv.sellerResponse.proposedDeduction || 0))))
      const approvedFinalAmount = Math.max(0, originalAmount - agreedDeduction)

      qv.status = 'adjustment_approved'
      qv.buyerProposalResponse = {
        action: 'accepted',
        notes: typeof notes === 'string' ? notes.trim() : 'Buyer agreed to seller proposed revised amount.',
        respondedAt: now,
      }
      qv.financialAdjustment = {
        ...qv.financialAdjustment,
        originalWinningBid: rate,
        originalTransactionAmount: originalAmount,
        physicalVerifiedWeight: weight,
        proposedDeduction: agreedDeduction,
        approvedDeduction: agreedDeduction,
        deductionReason: qv.sellerResponse.explanation || qv.buyerComments || 'Mutually agreed quality price adjustment',
        approvedFinalAmount,
        approvalMethod: 'buyer_seller_agreed',
        approvedBy: req.user._id,
        approvedAt: now,
      }

      appendQualityAudit(qv, {
        action: 'buyer_seller_adjustment_agreed',
        statusFrom,
        statusTo: 'adjustment_approved',
        performedBy: req.user._id,
        role: 'buyer',
        amount: approvedFinalAmount,
        deduction: agreedDeduction,
        notes: qv.buyerProposalResponse.notes,
      })

      await tx.save()
      await healAndReconcileTransactions(tx)

      await createNotification(
        tx.seller._id,
        'quality',
        `Buyer agreed to revised amount ₹${approvedFinalAmount.toLocaleString('en-IN')} (Deduction: ₹${agreedDeduction.toLocaleString('en-IN')}) for ${tx.material?.name}. Ready for final settlement.`,
        { transactionId: tx._id, subtype: 'adjustment_approved' }
      )
      await createNotification(
        tx.buyer._id,
        'payment',
        `Revised final amount approved for ${tx.material?.name}. Order is ready for remaining settlement.`,
        { transactionId: tx._id, subtype: 'settlement_ready' }
      )
    } else {
      const cleanNotes = typeof notes === 'string' && notes.trim() ? notes.trim() : 'Buyer rejected seller proposal and escalated to Admin.'
      qv.status = 'admin_review'
      qv.buyerProposalResponse = { action: 'rejected', notes: cleanNotes, respondedAt: now }
      qv.escalatedBy = req.user._id
      qv.escalatedAt = now
      qv.escalationReason = cleanNotes

      appendQualityAudit(qv, {
        action: 'buyer_rejected_proposal_escalated',
        statusFrom,
        statusTo: 'admin_review',
        performedBy: req.user._id,
        role: 'buyer',
        notes: cleanNotes,
      })

      await tx.save()
      await healAndReconcileTransactions(tx)

      await createNotification(
        tx.seller._id,
        'quality',
        `Buyer did not accept the proposed amount for ${tx.material?.name} and escalated the quality dispute to Admin review.`,
        { transactionId: tx._id, subtype: 'quality_escalated' }
      )
      await notifyAdmins(
        'quality',
        `Quality dispute escalated to Admin review for ${tx.material?.name} (#${tx.orderId || String(tx._id).slice(-6)}).`,
        { transactionId: tx._id, subtype: 'quality_escalated' }
      )
    }

    const txObj = tx.toObject ? tx.toObject() : tx
    res.json({
      message: decision === 'accept' ? 'Revised amount approved by mutual agreement.' : 'Proposal declined and escalated to Admin review.',
      qualityVerification: txObj.qualityVerification,
      transaction: txObj,
    })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// ─── 8. POST /api/quality/transaction/:transactionId/escalate ──────────────────
// Buyer or seller escalates quality disagreement to Admin
router.post('/transaction/:transactionId/escalate', protect, restrictTo('buyer', 'seller'), async (req, res) => {
  try {
    const tx = await populateTransactionForQuality(req.params.transactionId)
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })
    if (!canAccess(tx, req.user)) return res.status(403).json({ message: 'Not authorized' })

    const qv = ensureQualityContainer(tx)
    if (!['dispute_open', 'seller_response_pending', 'seller_accepted', 'seller_rejected'].includes(qv.status)) {
      return res.status(400).json({ message: `Cannot escalate transaction from status ${qv.status}.` })
    }

    const reason = typeof req.body.reason === 'string' && req.body.reason.trim()
      ? req.body.reason.trim()
      : 'Escalated to Admin due to disagreement over quality condition or price adjustment.'

    const statusFrom = qv.status
    qv.status = 'admin_review'
    qv.escalatedBy = req.user._id
    qv.escalatedAt = new Date()
    qv.escalationReason = reason

    appendQualityAudit(qv, {
      action: 'escalated_to_admin',
      statusFrom,
      statusTo: 'admin_review',
      performedBy: req.user._id,
      role: req.user.role,
      notes: reason,
    })

    await tx.save()
    await healAndReconcileTransactions(tx)

    const otherPartyId = req.user.role === 'buyer' ? tx.seller._id : tx.buyer._id
    await createNotification(
      otherPartyId,
      'quality',
      `Quality dispute for ${tx.material?.name} was escalated to Admin review by the ${req.user.role}.`,
      { transactionId: tx._id, subtype: 'quality_escalated' }
    )
    await notifyAdmins(
      'quality',
      `Admin review requested: Quality dispute escalated on #${tx.orderId || String(tx._id).slice(-6)} (${tx.material?.name}).`,
      { transactionId: tx._id, subtype: 'quality_escalated' }
    )

    const txObj = tx.toObject ? tx.toObject() : tx
    res.json({
      message: 'Quality dispute escalated to Admin for final resolution.',
      qualityVerification: txObj.qualityVerification,
      transaction: txObj,
    })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// ─── 9. GET /api/quality/admin/disputes ────────────────────────────────────────
// Admin fetches all quality verification disputes & history
router.get('/admin/disputes', protect, restrictTo('admin'), async (req, res) => {
  try {
    const statusFilter = req.query.status
    const query = {
      $or: [
        { 'qualityVerification.status': { $exists: true, $ne: 'quality_check_pending' } },
        { 'qualityVerification.actualImages.0': { $exists: true } },
      ],
    }
    if (statusFilter && statusFilter !== 'all') {
      if (statusFilter === 'open') {
        query['qualityVerification.status'] = { $in: [...OPEN_DISPUTE_STATUSES, 'seller_accepted'] }
      } else {
        query['qualityVerification.status'] = statusFilter
      }
    }

    const txns = await Transaction.find(query)
      .sort({ 'qualityVerification.reportedAt': -1, updatedAt: -1 })
      .populate('material', 'name category materialType grade description images unit location')
      .populate('buyer', 'name businessName email phone')
      .populate('seller', 'name businessName email phone ratingAverage ratingCount')
      .populate('qualityVerification.auditTrail.performedBy', 'name businessName role')
      .select('-razorpaySignature')
      .lean()

    await healAndReconcileTransactions(txns)

    res.json({ disputes: txns })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// ─── 10. POST /api/quality/admin/disputes/:transactionId/resolve ───────────────
// Admin resolves quality dispute (authoritative & audited)
router.post('/admin/disputes/:transactionId/resolve', protect, restrictTo('admin'), async (req, res) => {
  try {
    const { decision, approvedDeduction: rawDeduction, approvedFinalAmount: rawFinal, explanation } = req.body

    if (!['approve_adjustment', 'reject_dispute', 'custom_adjustment'].includes(decision)) {
      return res.status(400).json({ message: 'Decision must be approve_adjustment, reject_dispute, or custom_adjustment.' })
    }
    if (!explanation || typeof explanation !== 'string' || explanation.trim().length < 5) {
      return res.status(400).json({ message: 'Mandatory admin explanation (min 5 characters) is required.' })
    }

    const tx = await populateTransactionForQuality(req.params.transactionId)
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })
    if (['COMPLETED', 'CANCELLED'].includes(tx.orderStatus)) {
      return res.status(400).json({ message: `Cannot alter quality dispute for a ${tx.orderStatus} transaction.` })
    }

    const qv = ensureQualityContainer(tx)
    const { rate, weight, originalAmount } = getEffectiveScrapTotal(tx)
    const now = new Date()
    const statusFrom = qv.status

    let finalDeduction = 0
    if (decision === 'reject_dispute') {
      finalDeduction = 0
    } else if (decision === 'approve_adjustment') {
      if (rawDeduction !== undefined && String(rawDeduction).trim() !== '') {
        finalDeduction = Number(rawDeduction)
      } else if (qv.sellerResponse?.proposedDeduction > 0) {
        finalDeduction = Number(qv.sellerResponse.proposedDeduction)
      } else {
        finalDeduction = Number(qv.financialAdjustment?.requestedDeduction || 0)
      }
    } else if (decision === 'custom_adjustment') {
      if (rawFinal !== undefined && String(rawFinal).trim() !== '') {
        const targetFinal = Number(rawFinal)
        if (!Number.isFinite(targetFinal) || targetFinal < 0 || targetFinal > originalAmount) {
          return res.status(400).json({ message: `Approved final amount must be between ₹0 and ₹${originalAmount.toLocaleString('en-IN')}.` })
        }
        finalDeduction = originalAmount - targetFinal
      } else {
        finalDeduction = Number(rawDeduction)
      }
    }

    if (!Number.isFinite(finalDeduction) || finalDeduction < 0 || finalDeduction > originalAmount) {
      return res.status(400).json({
        message: `Approved deduction must be between ₹0 and ₹${originalAmount.toLocaleString('en-IN')}. Negative transaction amounts are prohibited.`,
      })
    }

    finalDeduction = Math.round(finalDeduction)
    const approvedFinalAmount = Math.max(0, originalAmount - finalDeduction)
    const newStatus = decision === 'reject_dispute' ? 'adjustment_rejected' : 'adjustment_approved'

    qv.status = newStatus
    qv.adminDecision = {
      decision,
      explanation: explanation.trim(),
      approvedDeduction: finalDeduction,
      approvedFinalAmount,
      decidedBy: req.user._id,
      decidedAt: now,
    }

    qv.financialAdjustment = {
      ...qv.financialAdjustment,
      originalWinningBid: rate,
      originalTransactionAmount: originalAmount,
      physicalVerifiedWeight: weight,
      approvedDeduction: finalDeduction,
      deductionReason: explanation.trim(),
      approvedFinalAmount,
      approvalMethod: 'admin_resolved',
      approvedBy: req.user._id,
      approvedAt: now,
    }

    appendQualityAudit(qv, {
      action: `admin_${decision}`,
      statusFrom,
      statusTo: newStatus,
      performedBy: req.user._id,
      role: 'admin',
      amount: approvedFinalAmount,
      deduction: finalDeduction,
      notes: explanation.trim(),
    })

    const settings = await getPlatformSettings()
    const r = reconcileTransaction(tx, settings)
    if (r.excessAdvanceAmount > 0) {
      tx.excessAdvanceReview = true
      tx.excessAdvanceAmount = r.excessAdvanceAmount
      if (!tx.refund || tx.refund.status === 'none') {
        tx.refund = {
          isRefundRequired: true,
          amount: r.excessAdvanceAmount,
          status: 'pending',
          method: 'none',
          notes: 'Advance already paid exceeds revised quality-adjusted payable amount.',
        }
      } else {
        tx.refund.isRefundRequired = true
        tx.refund.amount = r.excessAdvanceAmount
      }
    } else {
      tx.excessAdvanceReview = false
      tx.excessAdvanceAmount = 0
      if (tx.refund && tx.refund.status === 'pending') {
        tx.refund = { isRefundRequired: false, amount: 0, status: 'none', method: 'none' }
      }
    }

    await tx.save()
    await healAndReconcileTransactions(tx)

    await AuditLog.create({
      action: `quality_dispute_${decision}`,
      performedBy: req.user._id,
      targetId: tx._id,
      targetType: 'Transaction',
      details: `[${newStatus}] Original: ₹${originalAmount}, Deduction: ₹${finalDeduction}, Approved Final: ₹${approvedFinalAmount}. Notes: ${explanation.trim()}`,
      ip: req.ip,
    })

    const summaryMsg =
      decision === 'reject_dispute'
        ? `Admin resolved the quality dispute for ${tx.material?.name}: claim rejected (${explanation.trim()}). Original payable stands.`
        : `Admin approved a quality price adjustment for ${tx.material?.name}: deduction ₹${finalDeduction.toLocaleString('en-IN')}, revised scrap total ₹${approvedFinalAmount.toLocaleString('en-IN')}.`

    await createNotification(tx.buyer._id, 'quality', summaryMsg, {
      transactionId: tx._id,
      subtype: 'admin_dispute_resolved',
      approvedDeduction: finalDeduction,
      approvedFinalAmount,
    })
    await createNotification(tx.seller._id, 'quality', summaryMsg, {
      transactionId: tx._id,
      subtype: 'admin_dispute_resolved',
      approvedDeduction: finalDeduction,
      approvedFinalAmount,
    })

    if (r.isWeightConfirmed && r.excessAdvanceAmount === 0 && r.buyerOutstandingBalance > 0) {
      await createNotification(
        tx.buyer._id,
        'payment',
        `Transaction #${tx.orderId || String(tx._id).slice(-6)} is ready for final balance settlement of ₹${r.buyerOutstandingBalance.toLocaleString('en-IN')}.`,
        { transactionId: tx._id, subtype: 'settlement_ready' }
      )
    }

    const txObj = tx.toObject ? tx.toObject() : tx
    res.json({
      message: decision === 'reject_dispute' ? 'Quality dispute rejected and logged.' : 'Quality price adjustment approved and logged.',
      qualityVerification: txObj.qualityVerification,
      transaction: txObj,
    })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// ─── 11. POST /api/quality/transaction/:transactionId/rate ─────────────────────
// Buyer submits 1-5 star rating & review AFTER transaction completion
router.post('/transaction/:transactionId/rate', protect, restrictTo('buyer'), async (req, res) => {
  try {
    const tx = await Transaction.findById(req.params.transactionId)
      .populate('material', 'name')
      .populate('buyer', 'name businessName')
      .populate('seller', 'name businessName ratingAverage ratingCount')
    if (!tx) return res.status(404).json({ message: 'Transaction not found' })

    if (!tx.buyer._id.equals(req.user._id)) {
      return res.status(403).json({ message: 'Only the buyer in this transaction can rate the seller.' })
    }

    const settings = await getPlatformSettings()
    const r = reconcileTransaction(tx, settings)
    if (!r.isCompleted && tx.orderStatus !== 'COMPLETED') {
      return res.status(400).json({ message: 'Seller ratings are only permitted after the transaction is completed.' })
    }

    const parsedRating = Number(req.body.rating)
    if (!Number.isInteger(parsedRating) || parsedRating < 1 || parsedRating > 5) {
      return res.status(400).json({ message: 'Rating must be a whole star value from 1 to 5.' })
    }
    const reviewText = typeof req.body.review === 'string' ? req.body.review.trim().slice(0, 1000) : ''

    const existing = await Review.findOne({ transaction: tx._id })
    if (existing || tx.sellerRating?.reviewId) {
      return res.status(409).json({ message: 'You have already rated this seller for this transaction.' })
    }

    let createdReview
    try {
      createdReview = await Review.create({
        transaction: tx._id,
        material: tx.material?._id || tx.material,
        buyer: tx.buyer._id,
        seller: tx.seller._id,
        rating: parsedRating,
        review: reviewText,
      })
    } catch (dupErr) {
      if (dupErr?.code === 11000) {
        return res.status(409).json({ message: 'Duplicate rating prevented: this transaction has already been rated.' })
      }
      throw dupErr
    }

    // Safely recalculate Seller aggregate rating from authoritative Review documents
    const stats = await Review.aggregate([
      { $match: { seller: new mongoose.Types.ObjectId(tx.seller._id) } },
      { $group: { _id: '$seller', avg: { $avg: '$rating' }, count: { $sum: 1 } } },
    ])
    const avg = stats[0] ? Math.round(stats[0].avg * 10) / 10 : parsedRating
    const count = stats[0] ? stats[0].count : 1

    await User.findByIdAndUpdate(tx.seller._id, { ratingAverage: avg, ratingCount: count })

    tx.sellerRating = {
      reviewId: createdReview._id,
      rating: parsedRating,
      review: reviewText,
      ratedBy: req.user._id,
      ratedAt: createdReview.createdAt,
    }
    await tx.save()

    await createNotification(
      tx.seller._id,
      'rating',
      `Buyer ${tx.buyer?.businessName || tx.buyer?.name} rated your transaction for ${tx.material?.name} ${parsedRating}/5 stars!`,
      { transactionId: tx._id, rating: parsedRating, subtype: 'seller_rated' }
    )

    res.status(201).json({
      message: 'Thank you! Your rating has been submitted.',
      review: createdReview,
      sellerRating: { average: avg, count },
      transactionRating: tx.sellerRating,
    })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// ─── 12. GET /api/quality/seller/:sellerId/ratings ────────────────────────────
// Public / buyer-facing endpoint to view seller's average rating & reviews
router.get('/seller/:sellerId/ratings', async (req, res) => {
  try {
    const { sellerId } = req.params
    if (!mongoose.Types.ObjectId.isValid(sellerId)) {
      return res.status(400).json({ message: 'Invalid seller ID.' })
    }

    const [seller, reviews] = await Promise.all([
      User.findById(sellerId).select('name businessName ratingAverage ratingCount').lean(),
      Review.find({ seller: sellerId })
        .sort({ createdAt: -1 })
        .limit(25)
        .populate('buyer', 'name businessName')
        .populate('material', 'name category')
        .lean(),
    ])

    const count = seller?.ratingCount || reviews.length
    const average = seller?.ratingAverage || (reviews.length
      ? Math.round((reviews.reduce((s, r) => s + r.rating, 0) / reviews.length) * 10) / 10
      : 0)

    res.json({
      sellerId,
      average,
      count,
      reviews: reviews.map((rev) => ({
        _id: rev._id,
        rating: rev.rating,
        review: rev.review,
        createdAt: rev.createdAt,
        materialName: rev.material?.name || 'Scrap Lot',
        buyerName: rev.buyer?.businessName || rev.buyer?.name || 'Verified Buyer',
      })),
    })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

module.exports = router
