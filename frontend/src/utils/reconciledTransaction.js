/**
 * Single-source-of-truth accessor for reconciled transaction fields computed by the backend.
 * Avoids divergent frontend calculations or independent status derivations.
 */
export function getReconciled(tx) {
  if (!tx) return null
  if (tx.reconciled) return tx.reconciled

  const ratePerKg = Number(tx.ratePerKg ?? tx.bidAmount ?? 0)
  const initialQuantity = Number(tx.initialQuantity ?? tx.quantity ?? 1)
  const effectiveWeight = Number(tx.verifiedWeight || tx.finalWeighment || initialQuantity)
  const originalScrapValue = Math.round(ratePerKg * effectiveWeight)
  const qv = tx.qualityVerification || {}
  const qualityStatus = qv.status || 'quality_check_pending'
  const isQualityDisputeOpen = ['dispute_open', 'seller_response_pending', 'seller_rejected', 'admin_review', 'seller_accepted'].includes(qualityStatus)
  const hasApprovedQualityAdjustment = qualityStatus === 'adjustment_approved'
  const approvedQualityDeduction = hasApprovedQualityAdjustment
    ? Math.max(0, Math.min(originalScrapValue, Math.round(Number(qv.financialAdjustment?.approvedDeduction ?? qv.adminDecision?.approvedDeduction ?? 0))))
    : 0
  const scrapValue = Number(tx.materialTotal ?? tx.finalAmount ?? tx.totalAmount ?? Math.max(0, originalScrapValue - approvedQualityDeduction))
  const approvedFinalAmount = hasApprovedQualityAdjustment ? scrapValue : null
  const buyerCommissionRate = Number(tx.buyerCommissionRate ?? 1)
  const sellerCommissionRate = Number(tx.sellerCommissionRate ?? 1)
  const buyerCommission = Number(tx.buyerCommission ?? Math.round((scrapValue * buyerCommissionRate) / 100))
  const sellerCommission = Number(tx.sellerCommission ?? Math.round((scrapValue * sellerCommissionRate) / 100))
  const totalCommission = Number(tx.totalCommission ?? (buyerCommission + sellerCommission))
  const totalBuyerPayable = Number(tx.totalBuyerPayable ?? (scrapValue + buyerCommission))
  const sellerPayout = Number(tx.sellerPayout ?? Math.max(0, scrapValue - sellerCommission))
  const advancePercentage = Number(tx.advancePercentage ?? 10)
  const buyerAdvanceAmount = Number(tx.advanceAmount ?? Math.round((totalBuyerPayable * advancePercentage) / 100))
  const buyerBalanceAmount = Number(tx.buyerBalanceAmount ?? Math.max(0, totalBuyerPayable - buyerAdvanceAmount))
  const sellerAdvanceAmount = Number(tx.sellerAdvanceAmount ?? Math.round((sellerPayout * advancePercentage) / 100))
  const sellerBalanceAmount = Number(tx.sellerBalanceAmount ?? Math.max(0, sellerPayout - sellerAdvanceAmount))

  return {
    ratePerKg,
    initialQuantity,
    hasVerifiedOrSubmittedWeight: Boolean(tx.verifiedWeight || tx.finalWeighment),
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
    settlementMode: 'two_stage',
    advancePercentage,
    buyerAdvanceAmount,
    buyerBalanceAmount,
    buyerAdvancePaidAmount: tx.advancePaid ? buyerAdvanceAmount : 0,
    buyerBalancePaidAmount: tx.balancePaid ? buyerBalanceAmount : 0,
    buyerPaidTotal: (tx.advancePaid ? buyerAdvanceAmount : 0) + (tx.balancePaid ? buyerBalanceAmount : 0),
    buyerOutstandingBalance: Number(tx.remainingBalance ?? Math.max(0, totalBuyerPayable - (tx.advancePaid ? buyerAdvanceAmount : 0) - (tx.balancePaid ? buyerBalanceAmount : 0))),
    excessAdvanceAmount: Number(tx.excessAdvanceAmount ?? 0),
    isRefundPending: Boolean(Number(tx.excessAdvanceAmount ?? 0) > 0 && !['processed', 'credited'].includes(tx.refund?.status || 'none')),
    refundStatus: tx.refund?.status || 'none',
    refundAmount: Number(tx.refund?.amount ?? tx.excessAdvanceAmount ?? 0),
    sellerAdvanceAmount,
    sellerBalanceAmount,
    sellerAdvanceReceivedAmount: tx.advancePaid ? sellerAdvanceAmount : 0,
    sellerBalanceReceivedAmount: tx.balancePaid ? sellerBalanceAmount : 0,
    sellerReceivedTotal: (tx.advancePaid ? sellerAdvanceAmount : 0) + (tx.balancePaid ? sellerBalanceAmount : 0),
    sellerRemainingReceivable: Math.max(0, sellerPayout - (tx.advancePaid ? sellerAdvanceAmount : 0) - (tx.balancePaid ? sellerBalanceAmount : 0)),
    isAdvancePaidVerified: Boolean(tx.advancePaid),
    isAdvanceSubmittedAwaitingSeller: false,
    isBalancePaidVerified: Boolean(tx.balancePaid),
    isBalanceSubmittedAwaitingSeller: tx.paymentStatus === 'PROCESSING',
    isLegacyPaidVerified: false,
    isWeightSubmitted: tx.weightVerificationStatus === 'weight_submitted',
    isWeightDisputed: tx.weightVerificationStatus === 'weight_disputed' || tx.weightVerificationStatus === 'admin_review',
    isWeightConfirmed: tx.weightVerificationStatus === 'weight_confirmed',
    isCompleted: false,
    unifiedStatus: tx.orderStatus || 'ORDER_PLACED',
    statusLabel: tx.orderStatus || 'Order Placed',
    paymentStatusNormalized: tx.paymentStatus || 'PENDING',
    paymentStatusLabel: tx.paymentStatus || 'Pending',
    confirmations: {
      buyerWeightConfirmed: tx.weightVerificationStatus === 'weight_confirmed',
      buyerPaymentCompleted: Boolean(tx.balancePaid),
      confirmedByBuyer: Boolean(tx.confirmedByBuyer),
      buyerPendingReason: 'Pending',
      sellerWeightSubmitted: Boolean(tx.weightSubmittedAt),
      sellerAdvanceConfirmed: Boolean(tx.advancePaid),
      sellerBalanceConfirmed: Boolean(tx.sellerConfirmation?.isConfirmed),
      confirmedBySeller: Boolean(tx.confirmedBySeller),
      sellerPendingReason: 'Pending',
    },
  }
}
