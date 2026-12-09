const Setting = require('../models/Setting')

const DEFAULT_SETTINGS = {
  advancePercentage: 10,
  buyerCommission: 1,
  sellerCommission: 1,
  platformCommission: 2,
}

/**
 * Load platform settings without mutating existing DB records.
 */
async function getPlatformSettings() {
  try {
    const docs = await Setting.find().lean()
    const map = {}
    for (const d of docs) {
      map[d.key] = d.value
    }

    const adv = Number(map.advancePercentage)
    const bComm = Number(map.buyerCommission)
    const sComm = Number(map.sellerCommission)
    const pComm = Number(map.platformCommission)

    const advancePercentage = !isNaN(adv) && adv > 0 && adv <= 100 ? adv : DEFAULT_SETTINGS.advancePercentage
    const buyerCommission = !isNaN(bComm) && bComm >= 0 ? bComm : DEFAULT_SETTINGS.buyerCommission
    const sellerCommission = !isNaN(sComm) && sComm >= 0 ? sComm : DEFAULT_SETTINGS.sellerCommission
    const platformCommission = !isNaN(pComm) && pComm >= 0 ? pComm : (buyerCommission + sellerCommission)

    return {
      advancePercentage,
      buyerCommission,
      sellerCommission,
      platformCommission,
    }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

function hasPaymentRecord(details) {
  if (!details) return false
  return Boolean(
    (typeof details.transactionReference === 'string' && details.transactionReference.trim().length > 0) ||
    (typeof details.razorpayPaymentId === 'string' && details.razorpayPaymentId.trim().length > 0) ||
    details.paidAt
  )
}

/**
 * Safe integer paise helper: multiplies decimal numbers cleanly and rounds to nearest rupee.
 */
function toPaise(amountInRupees) {
  return Math.round((Number(amountInRupees) || 0) * 100)
}

function paiseToRupees(paise) {
  return Math.round((Number(paise) || 0) / 100)
}

/**
 * Single source of truth for reconciling a transaction's amounts, payment verification,
 * buyer/seller confirmations, and unified status across Buyer, Seller, Admin & Receipts.
 */
function reconcileTransaction(tx, settings = DEFAULT_SETTINGS) {
  if (!tx) return null

  const ratePerKg = Number(tx.ratePerKg ?? tx.bidAmount ?? 0)
  const initialQuantity = Number(tx.initialQuantity ?? tx.quantity ?? 1)

  const hasSubmittedOrConfirmedWeight = Boolean(
    (
      tx.weightSubmittedAt ||
      tx.weightConfirmedAt ||
      ['weight_submitted', 'weight_confirmed', 'weight_disputed', 'admin_review'].includes(tx.weightVerificationStatus)
    ) &&
    Number(tx.verifiedWeight || tx.finalWeighment) > 0
  )

  const effectiveWeight = hasSubmittedOrConfirmedWeight
    ? Number(tx.verifiedWeight || tx.finalWeighment)
    : initialQuantity

  // Safe integer paise arithmetic
  const originalScrapValuePaise = Math.round(effectiveWeight * ratePerKg * 100)
  const originalScrapValue = paiseToRupees(originalScrapValuePaise)

  // Quality Verification & Price Adjustment (only when mutually agreed or admin resolved)
  const qv = tx.qualityVerification || {}
  const qualityStatus = qv.status || 'quality_check_pending'
  const isQualityDisputeOpen = ['dispute_open', 'seller_response_pending', 'seller_rejected', 'admin_review', 'seller_accepted'].includes(qualityStatus)
  const hasApprovedQualityAdjustment = qualityStatus === 'adjustment_approved'
  const rawApprovedDeduction = hasApprovedQualityAdjustment
    ? Number(qv.financialAdjustment?.approvedDeduction ?? qv.adminDecision?.approvedDeduction ?? 0)
    : 0
  const approvedQualityDeduction = Math.max(0, Math.min(originalScrapValue, Math.round(rawApprovedDeduction)))
  const scrapValue = Math.max(0, originalScrapValue - approvedQualityDeduction)
  const scrapValuePaise = Math.round(scrapValue * 100)
  const approvedFinalAmount = hasApprovedQualityAdjustment ? scrapValue : null

  const buyerCommissionRate =
    tx.buyerCommissionRate !== undefined && tx.buyerCommissionRate !== null
      ? Number(tx.buyerCommissionRate)
      : Number(settings.buyerCommission ?? 1)
  const sellerCommissionRate =
    tx.sellerCommissionRate !== undefined && tx.sellerCommissionRate !== null
      ? Number(tx.sellerCommissionRate)
      : Number(settings.sellerCommission ?? 1)

  const buyerFeePaise = Math.round((scrapValuePaise * buyerCommissionRate) / 100)
  const sellerFeePaise = Math.round((scrapValuePaise * sellerCommissionRate) / 100)

  const buyerCommission = paiseToRupees(buyerFeePaise)
  const sellerCommission = paiseToRupees(sellerFeePaise)
  const totalCommission = buyerCommission + sellerCommission

  const totalBuyerPayable = scrapValue + buyerCommission
  const sellerPayout = Math.max(0, scrapValue - sellerCommission)

  // Determine settlement mode: 'two_stage' vs legacy 'single'
  const usedTwoStage = Boolean(
    tx.advancePaid ||
    hasPaymentRecord(tx.advanceDetails) ||
    tx.balancePaid ||
    hasPaymentRecord(tx.balanceDetails)
  )
  const isLegacySingleMode = Boolean(
    !usedTwoStage &&
    ['PAID', 'CASH_RECEIVED'].includes(tx.paymentStatus) &&
    hasPaymentRecord(tx.paymentDetails)
  )
  const settlementMode = isLegacySingleMode ? 'single' : 'two_stage'

  // Preserve historical advancePercentage if advance was already initiated/paid or explicitly recorded
  const rawAdvPct = Number(tx.advancePercentage)
  const advancePercentage =
    !isNaN(rawAdvPct) && rawAdvPct > 0 && rawAdvPct <= 100
      ? rawAdvPct
      : Number(settings.advancePercentage ?? 10)

  // Verify actual payment records (never trust bare status strings alone)
  const advanceRecordExists = Boolean(tx.advancePaid && (hasPaymentRecord(tx.advanceDetails) || tx.advancePaidAt))
  const advanceConfirmed = Boolean(
    tx.advanceDetails?.isConfirmed ||
    (tx.advancePaid && tx.advancePaymentMethod === 'upi' && hasPaymentRecord(tx.advanceDetails))
  )
  const isAdvancePaidVerified = advanceRecordExists && advanceConfirmed
  const isAdvanceSubmittedAwaitingSeller = Boolean(
    !isAdvancePaidVerified &&
    hasPaymentRecord(tx.advanceDetails) &&
    !tx.advanceDetails?.isConfirmed
  )

  const balanceRecordExists = Boolean(
    tx.balancePaid &&
    (hasPaymentRecord(tx.balanceDetails) || tx.balancePaidAt || hasPaymentRecord(tx.paymentDetails))
  )
  const balanceConfirmed = Boolean(
    tx.sellerConfirmation?.isConfirmed &&
    (tx.balanceDetails?.isConfirmed || hasPaymentRecord(tx.paymentDetails))
  )
  const isBalancePaidVerified = balanceRecordExists && balanceConfirmed
  const isBalanceSubmittedAwaitingSeller = Boolean(
    !isBalancePaidVerified &&
    (hasPaymentRecord(tx.balanceDetails) || (isAdvancePaidVerified && tx.paymentStatus === 'PROCESSING')) &&
    !tx.sellerConfirmation?.isConfirmed
  )

  const isLegacyPaidVerified = Boolean(
    isLegacySingleMode &&
    ['PAID', 'CASH_RECEIVED'].includes(tx.paymentStatus) &&
    hasPaymentRecord(tx.paymentDetails) &&
    tx.sellerConfirmation?.isConfirmed === true
  )

  // Separate Advance & Balance Schedules for Buyer Payable vs Seller Net Payout
  let buyerAdvanceAmount = 0
  let buyerBalanceAmount = totalBuyerPayable
  let sellerAdvanceAmount = 0
  let sellerBalanceAmount = sellerPayout

  if (settlementMode === 'two_stage') {
    buyerAdvanceAmount =
      isAdvancePaidVerified && Number(tx.advanceAmount) > 0
        ? Number(tx.advanceAmount)
        : Math.round((totalBuyerPayable * advancePercentage) / 100)
    buyerBalanceAmount = Math.max(0, totalBuyerPayable - buyerAdvanceAmount)

    sellerAdvanceAmount = Math.round((sellerPayout * advancePercentage) / 100)
    sellerBalanceAmount = Math.max(0, sellerPayout - sellerAdvanceAmount)
  }

  // Verified paid / received amounts
  let buyerAdvancePaidAmount = 0
  let buyerBalancePaidAmount = 0
  let sellerAdvanceReceivedAmount = 0
  let sellerBalanceReceivedAmount = 0

  if (settlementMode === 'single') {
    if (isLegacyPaidVerified) {
      buyerBalancePaidAmount = totalBuyerPayable
      sellerBalanceReceivedAmount = sellerPayout
    }
  } else {
    if (isAdvancePaidVerified) {
      buyerAdvancePaidAmount = buyerAdvanceAmount
      sellerAdvanceReceivedAmount = sellerAdvanceAmount
    }
    if (isBalancePaidVerified) {
      buyerBalancePaidAmount = buyerBalanceAmount
      sellerBalanceReceivedAmount = sellerBalanceAmount
    }
  }

  const buyerPaidTotal = buyerAdvancePaidAmount + buyerBalancePaidAmount
  const buyerOutstandingBalance = Math.max(0, totalBuyerPayable - buyerPaidTotal)
  const excessAdvanceAmount = buyerPaidTotal > totalBuyerPayable ? buyerPaidTotal - totalBuyerPayable : 0
  const refundStatus = tx.refund?.status || 'none'
  const isRefundPending = Boolean(excessAdvanceAmount > 0 && !['processed', 'credited'].includes(refundStatus))

  const sellerReceivedTotal = sellerAdvanceReceivedAmount + sellerBalanceReceivedAmount
  const sellerRemainingReceivable = Math.max(0, sellerPayout - sellerReceivedTotal)

  // Weight & dispute verification
  const isCancelled = tx.orderStatus === 'CANCELLED' || tx.paymentStatus === 'cancelled'
  const isPaymentFailed = tx.paymentStatus === 'FAILED' || tx.paymentStatus === 'payment_failed'
  const isWeightDisputed = Boolean(
    tx.weightVerificationStatus === 'weight_disputed' ||
    tx.weightVerificationStatus === 'admin_review' ||
    (tx.dispute?.isDisputed && !['resolved', 'none'].includes(tx.dispute?.status || 'open'))
  )
  const isWeightSubmitted = Boolean(
    tx.weightVerificationStatus === 'weight_submitted' &&
    hasSubmittedOrConfirmedWeight &&
    !isWeightDisputed
  )
  const isWeightConfirmed = Boolean(
    tx.weightVerificationStatus === 'weight_confirmed' &&
    hasSubmittedOrConfirmedWeight &&
    !isWeightDisputed
  )

  // Master Completion Gate: requires weight confirmed + no open disputes + verified payments + 0 balance + refund settled (if any)
  const zeroBalanceAfterAdjustment = Boolean(
    hasApprovedQualityAdjustment &&
    isAdvancePaidVerified &&
    buyerOutstandingBalance === 0 &&
    !isRefundPending
  )
  const isCompleted = Boolean(
    !isCancelled &&
    !isPaymentFailed &&
    !isWeightDisputed &&
    !isQualityDisputeOpen &&
    !isRefundPending &&
    isWeightConfirmed &&
    ((isAdvancePaidVerified && isBalancePaidVerified) || isLegacyPaidVerified || zeroBalanceAfterAdjustment) &&
    (tx.sellerConfirmation?.isConfirmed === true || zeroBalanceAfterAdjustment) &&
    buyerOutstandingBalance === 0
  )

  // Unified Cross-Role Status (Single Source of Truth)
  let unifiedStatus = 'ORDER_PLACED'
  let statusLabel = `Order Placed · ${advancePercentage}% Advance Due`
  let paymentStatusNormalized = 'PENDING'
  let paymentStatusLabel = 'Pending'

  if (isCancelled) {
    unifiedStatus = 'CANCELLED'
    statusLabel = 'Cancelled'
    paymentStatusNormalized = 'cancelled'
    paymentStatusLabel = 'Cancelled'
  } else if (isQualityDisputeOpen) {
    unifiedStatus = 'DISPUTED'
    statusLabel =
      qualityStatus === 'admin_review'
        ? 'Quality Dispute · Admin Review'
        : qualityStatus === 'seller_rejected'
          ? 'Quality Issue · Seller Rejected'
          : qualityStatus === 'seller_accepted'
            ? 'Quality Proposal · Buyer Review'
            : 'Quality Issue Disputed'
    paymentStatusNormalized = isAdvancePaidVerified ? 'advance_paid' : 'disputed'
    paymentStatusLabel = isAdvancePaidVerified ? 'Advance Paid (Paused · Quality Dispute)' : 'Disputed'
  } else if (isWeightDisputed) {
    unifiedStatus = 'DISPUTED'
    statusLabel = tx.weightVerificationStatus === 'admin_review' ? 'Admin Review (Disputed)' : 'Weight Disputed'
    paymentStatusNormalized = isAdvancePaidVerified ? 'advance_paid' : 'disputed'
    paymentStatusLabel = isAdvancePaidVerified ? 'Advance Paid (Paused)' : 'Disputed'
  } else if (isRefundPending && isWeightConfirmed) {
    unifiedStatus = 'PAYMENT_PENDING'
    statusLabel = 'Excess Advance Refund / Credit Pending'
    paymentStatusNormalized = 'REFUND_REQUIRED'
    paymentStatusLabel = `Refund / Credit Due (₹${excessAdvanceAmount.toLocaleString('en-IN')})`
  } else if (isPaymentFailed) {
    unifiedStatus = 'PAYMENT_FAILED'
    statusLabel = 'Payment Disputed / Failed'
    paymentStatusNormalized = 'FAILED'
    paymentStatusLabel = 'Failed / Disputed'
  } else if (isCompleted) {
    unifiedStatus = 'COMPLETED'
    statusLabel = 'Completed & Settled'
    paymentStatusNormalized = tx.paymentStatus === 'CASH_RECEIVED' ? 'CASH_RECEIVED' : 'PAID'
    paymentStatusLabel = tx.paymentStatus === 'CASH_RECEIVED' ? 'Cash Received (Settled)' : 'Paid (Settled)'
  } else if (isBalanceSubmittedAwaitingSeller) {
    unifiedStatus = 'BALANCE_VERIFICATION_PENDING'
    statusLabel = 'Balance Submitted · Seller Confirmation Pending'
    paymentStatusNormalized = 'PROCESSING'
    paymentStatusLabel = 'Balance Verification Pending'
  } else if (isWeightConfirmed && isAdvancePaidVerified) {
    unifiedStatus = 'PAYMENT_PENDING'
    statusLabel = 'Weight Confirmed · Balance Due'
    paymentStatusNormalized = 'balance_pending'
    paymentStatusLabel = 'Advance Paid · Balance Due'
  } else if (isWeightSubmitted) {
    unifiedStatus = 'WEIGHT_VERIFIED'
    statusLabel = 'Weight Submitted · Buyer Confirmation Pending'
    paymentStatusNormalized = isAdvancePaidVerified ? 'advance_paid' : 'PENDING'
    paymentStatusLabel = isAdvancePaidVerified ? 'Advance Paid' : 'Pending'
  } else if (tx.orderStatus === 'COLLECTED' && isAdvancePaidVerified) {
    unifiedStatus = 'COLLECTED'
    statusLabel = 'Scrap Collected · Weighment Pending'
    paymentStatusNormalized = 'advance_paid'
    paymentStatusLabel = 'Advance Paid'
  } else if (isAdvancePaidVerified) {
    unifiedStatus = 'PICKUP_SCHEDULED'
    statusLabel = `${advancePercentage}% Advance Paid · Pickup Scheduled`
    paymentStatusNormalized = 'advance_paid'
    paymentStatusLabel = 'Advance Paid'
  } else if (isAdvanceSubmittedAwaitingSeller) {
    unifiedStatus = 'ADVANCE_VERIFICATION_PENDING'
    statusLabel = `${advancePercentage}% Advance Submitted · Seller Confirmation Pending`
    paymentStatusNormalized = 'advance_pending'
    paymentStatusLabel = 'Advance Verification Pending'
  } else if (tx.orderStatus === 'ACCEPTED') {
    unifiedStatus = 'ACCEPTED'
    statusLabel = `Order Accepted · ${advancePercentage}% Advance Due`
    paymentStatusNormalized = 'PENDING'
    paymentStatusLabel = 'Pending'
  }

  // Granular Confirmation States
  const buyerWeightConfirmed = isWeightConfirmed
  const buyerPaymentCompleted = isBalancePaidVerified || isLegacyPaidVerified
  const confirmedByBuyer = buyerWeightConfirmed && buyerPaymentCompleted

  let buyerPendingReason = 'Confirmed'
  if (isCancelled) buyerPendingReason = 'Cancelled'
  else if (!isAdvancePaidVerified && !isLegacyPaidVerified) buyerPendingReason = `${advancePercentage}% advance pending`
  else if (isWeightDisputed) buyerPendingReason = 'Weight dispute open'
  else if (!buyerWeightConfirmed) buyerPendingReason = 'Weight confirmation pending'
  else if (!buyerPaymentCompleted) buyerPendingReason = 'Balance payment pending'

  const sellerWeightSubmitted = Boolean(tx.weightSubmittedAt || isWeightSubmitted || isWeightConfirmed)
  const sellerAdvanceConfirmed = isAdvancePaidVerified || isLegacyPaidVerified
  const sellerBalanceConfirmed = Boolean(tx.sellerConfirmation?.isConfirmed) && (isBalancePaidVerified || isLegacyPaidVerified)
  const confirmedBySeller = sellerWeightSubmitted && sellerBalanceConfirmed

  let sellerPendingReason = 'Confirmed'
  if (isCancelled) sellerPendingReason = 'Cancelled'
  else if (isAdvanceSubmittedAwaitingSeller) sellerPendingReason = 'Confirm advance receipt'
  else if (tx.orderStatus === 'ORDER_PLACED') sellerPendingReason = 'Accept order'
  else if (!sellerWeightSubmitted) sellerPendingReason = 'Submit scale weight'
  else if (isWeightDisputed) sellerPendingReason = 'Dispute resolution pending'
  else if (isBalanceSubmittedAwaitingSeller) sellerPendingReason = 'Confirm balance receipt'
  else if (!sellerBalanceConfirmed) sellerPendingReason = 'Final payment confirmation pending'

  return {
    ratePerKg,
    initialQuantity,
    hasVerifiedOrSubmittedWeight: hasSubmittedOrConfirmedWeight,
    effectiveWeight,
    originalScrapValue,
    approvedQualityDeduction,
    approvedFinalAmount,
    hasApprovedQualityAdjustment,
    isQualityDisputeOpen,
    qualityStatus,
    scrapValue,
    buyerCommissionRate,
    sellerCommissionRate,
    buyerCommission,
    sellerCommission,
    totalCommission,
    totalBuyerPayable,
    sellerPayout,
    settlementMode,
    advancePercentage,
    // Buyer breakdown
    buyerAdvanceAmount,
    buyerBalanceAmount,
    buyerAdvancePaidAmount,
    buyerBalancePaidAmount,
    buyerPaidTotal,
    buyerOutstandingBalance,
    excessAdvanceAmount,
    isRefundPending,
    refundStatus,
    refundAmount: Number(tx.refund?.amount ?? excessAdvanceAmount ?? 0),
    // Seller breakdown
    sellerAdvanceAmount,
    sellerBalanceAmount,
    sellerAdvanceReceivedAmount,
    sellerBalanceReceivedAmount,
    sellerReceivedTotal,
    sellerRemainingReceivable,
    // Verification flags
    isAdvancePaidVerified,
    isAdvanceSubmittedAwaitingSeller,
    isBalancePaidVerified,
    isBalanceSubmittedAwaitingSeller,
    isLegacyPaidVerified,
    isWeightSubmitted,
    isWeightDisputed,
    isWeightConfirmed,
    isCompleted,
    // Unified Statuses
    unifiedStatus,
    statusLabel,
    paymentStatusNormalized,
    paymentStatusLabel,
    // Confirmations
    confirmations: {
      buyerWeightConfirmed,
      buyerPaymentCompleted,
      confirmedByBuyer,
      buyerPendingReason,
      sellerWeightSubmitted,
      sellerAdvanceConfirmed,
      sellerBalanceConfirmed,
      confirmedBySeller,
      sellerPendingReason,
    },
  }
}

/**
 * Shared DB healer & reconciler used across Buyer, Seller, Admin & Payment endpoints.
 * Ensures every transaction returned to any dashboard comes from the exact same source of truth.
 */
async function healAndReconcileTransactions(txns) {
  if (!txns) return txns
  const Transaction = require('../models/Transaction')
  const BusinessProfile = require('../models/BusinessProfile')
  const settings = await getPlatformSettings()

  const isArray = Array.isArray(txns)
  const list = isArray ? txns : [txns]

  for (const tx of list) {
    if (!tx || !tx._id) continue

    let changed = false

    if (!tx.ratePerKg && tx.bidAmount) {
      tx.ratePerKg = tx.bidAmount
      changed = true
    }
    if (!tx.initialQuantity && tx.quantity) {
      tx.initialQuantity = tx.quantity
      changed = true
    }

    if (
      (!tx.weightVerificationStatus || tx.weightVerificationStatus === 'awaiting_weight') &&
      !tx.weightSubmittedAt &&
      !tx.weightConfirmedAt &&
      (tx.verifiedWeight || tx.finalWeighment)
    ) {
      tx.verifiedWeight = null
      tx.finalWeighment = null
      changed = true
    }

    if (!tx.verifiedWeight && tx.finalWeighment) {
      tx.verifiedWeight = tx.finalWeighment
      changed = true
    }
    if (!tx.finalWeighment && tx.verifiedWeight) {
      tx.finalWeighment = tx.verifiedWeight
      changed = true
    }

    const r = reconcileTransaction(tx, settings)

    const syncField = (field, value) => {
      if (tx[field] !== value) {
        tx[field] = value
        changed = true
      }
    }

    syncField('materialTotal', r.scrapValue)
    syncField('finalAmount', r.scrapValue)
    syncField('totalAmount', r.scrapValue)
    syncField('buyerCommissionRate', r.buyerCommissionRate)
    syncField('sellerCommissionRate', r.sellerCommissionRate)
    syncField('buyerCommission', r.buyerCommission)
    syncField('sellerCommission', r.sellerCommission)
    syncField('totalCommission', r.totalCommission)
    syncField('totalBuyerPayable', r.totalBuyerPayable)
    syncField('sellerPayout', r.sellerPayout)
    syncField('advancePercentage', r.advancePercentage)
    syncField('advanceAmount', r.buyerAdvanceAmount)
    syncField('buyerBalanceAmount', r.buyerBalanceAmount)
    syncField('sellerAdvanceAmount', r.sellerAdvanceAmount)
    syncField('sellerBalanceAmount', r.sellerBalanceAmount)
    syncField('remainingBalance', r.buyerOutstandingBalance)
    syncField('confirmedByBuyer', r.confirmations.confirmedByBuyer)
    syncField('confirmedBySeller', r.confirmations.confirmedBySeller)
    syncField('excessAdvanceReview', r.excessAdvanceAmount > 0)
    syncField('excessAdvanceAmount', r.excessAdvanceAmount)

    if (r.excessAdvanceAmount > 0) {
      if (!tx.refund || tx.refund.status === 'none') {
        tx.refund = {
          isRefundRequired: true,
          amount: r.excessAdvanceAmount,
          status: 'pending',
          method: 'none',
          notes: 'Advance already paid exceeds revised payable amount.',
        }
        changed = true
      } else if (tx.refund.amount !== r.excessAdvanceAmount || !tx.refund.isRefundRequired) {
        tx.refund.isRefundRequired = true
        tx.refund.amount = r.excessAdvanceAmount
        changed = true
      }
    }

    if (!tx.orderId) {
      const suffix = Math.floor(10000 + Math.random() * 90000)
      tx.orderId = `ORD-${new Date().getFullYear()}-${suffix}`
      changed = true
    }

    if (!tx.receiptNumber && r.isCompleted) {
      const suffix = Math.floor(10000 + Math.random() * 90000)
      tx.receiptNumber = `RCP-${new Date().getFullYear()}-${suffix}`
      changed = true
    }

    const needsPaymentInfo =
      !tx.sellerPaymentInfo ||
      !tx.sellerPaymentInfo.businessName ||
      (!r.isCompleted && !tx.balancePaid && (!tx.sellerPaymentInfo.upiQrCodeUrl || !tx.sellerPaymentInfo.preferredMethod))

    if (needsPaymentInfo) {
      try {
        const sellerId = tx.seller?._id || tx.seller
        if (sellerId) {
          const profile = await BusinessProfile.findOne({ user: sellerId }).lean()
          if (profile) {
            const nextInfo = {
              preferredMethod:   profile.paymentPreferences?.preferredMethod || tx.sellerPaymentInfo?.preferredMethod || 'either',
              businessName:      profile.businessName || tx.sellerPaymentInfo?.businessName || '',
              accountHolderName: profile.paymentPreferences?.accountHolderName || profile.authorizedPerson || tx.sellerPaymentInfo?.accountHolderName || '',
              upiId:             profile.paymentPreferences?.upiId || tx.sellerPaymentInfo?.upiId || '',
              upiQrCodeUrl:      profile.paymentPreferences?.upiQrCodeUrl || tx.sellerPaymentInfo?.upiQrCodeUrl || '',
              bankName:          profile.paymentPreferences?.bankName || tx.sellerPaymentInfo?.bankName || '',
              accountNumber:     profile.paymentPreferences?.accountNumber || tx.sellerPaymentInfo?.accountNumber || '',
              ifscCode:          profile.paymentPreferences?.ifscCode || tx.sellerPaymentInfo?.ifscCode || '',
            }
            if (JSON.stringify(tx.sellerPaymentInfo || {}) !== JSON.stringify(nextInfo)) {
              tx.sellerPaymentInfo = nextInfo
              changed = true
            }
          }
        }
      } catch {}
    }

    if (changed) {
      if (typeof tx.save === 'function') {
        await tx.save()
      } else {
        await Transaction.findByIdAndUpdate(tx._id, {
          ratePerKg: tx.ratePerKg,
          initialQuantity: tx.initialQuantity,
          verifiedWeight: tx.verifiedWeight ?? null,
          finalWeighment: tx.finalWeighment ?? null,
          materialTotal: tx.materialTotal,
          finalAmount: tx.finalAmount,
          totalAmount: tx.totalAmount,
          buyerCommissionRate: tx.buyerCommissionRate,
          sellerCommissionRate: tx.sellerCommissionRate,
          buyerCommission: tx.buyerCommission,
          sellerCommission: tx.sellerCommission,
          totalCommission: tx.totalCommission,
          totalBuyerPayable: tx.totalBuyerPayable,
          sellerPayout: tx.sellerPayout,
          advancePercentage: tx.advancePercentage,
          advanceAmount: tx.advanceAmount,
          buyerBalanceAmount: tx.buyerBalanceAmount,
          sellerAdvanceAmount: tx.sellerAdvanceAmount,
          sellerBalanceAmount: tx.sellerBalanceAmount,
          remainingBalance: tx.remainingBalance,
          confirmedByBuyer: tx.confirmedByBuyer,
          confirmedBySeller: tx.confirmedBySeller,
          excessAdvanceReview: tx.excessAdvanceReview,
          excessAdvanceAmount: tx.excessAdvanceAmount,
          refund: tx.refund,
          orderId: tx.orderId,
          receiptNumber: tx.receiptNumber,
          sellerPaymentInfo: tx.sellerPaymentInfo,
        })
      }
    }

    // Attach canonical reconciled object for all API consumers
    if (tx._doc) {
      tx._doc.reconciled = r
    } else {
      tx.reconciled = r
    }
  }

  return isArray ? list : list[0]
}

module.exports = {
  DEFAULT_SETTINGS,
  getPlatformSettings,
  hasPaymentRecord,
  toPaise,
  paiseToRupees,
  reconcileTransaction,
  healAndReconcileTransactions,
}
