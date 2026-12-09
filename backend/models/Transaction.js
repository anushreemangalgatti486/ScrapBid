const mongoose = require('mongoose')
const { reconcileTransaction } = require('../utils/transactionReconciler')

const transactionSchema = new mongoose.Schema({
  // Unique human-readable Order / Transaction IDs
  orderId:       { type: String, unique: true, sparse: true, index: true },
  receiptNumber: { type: String, unique: true, sparse: true, index: true },

  material:    { type: mongoose.Schema.Types.ObjectId, ref: 'Material', required: true },
  buyer:       { type: mongoose.Schema.Types.ObjectId, ref: 'User',     required: true },
  seller:      { type: mongoose.Schema.Types.ObjectId, ref: 'User',     required: true },
  winningBid:  { type: mongoose.Schema.Types.ObjectId, ref: 'Bid' },

  // ── Pricing & Verified Weight ──
  ratePerKg:      { type: Number, required: true },  // agreed winning price per kg/unit (e.g. ₹600/kg)
  bidAmount:      { type: Number },                  // alias for ratePerKg
  initialQuantity:{ type: Number, default: 1 },      // originally estimated lot quantity (e.g. 10 kg)
  quantity:       { type: Number },                  // quantity alias
  unit:           { type: String, default: 'kg' },   // 'kg', 'tonnes'

  verifiedWeight: { type: Number },                  // actual scrap weight verified after pickup (e.g. 10 kg)
  finalWeighment: { type: Number },                  // alias for verifiedWeight
  materialTotal:  { type: Number },                  // pure scrap material total (ratePerKg * weight)
  finalAmount:    { type: Number },                  // verifiedWeight * ratePerKg (e.g. ₹6,000)
  totalAmount:    { type: Number },                  // estimated amount before weighment or final amount after

  // ── Admin Platform Commission (1% Buyer + 1% Seller = 2% Admin) ──
  buyerCommissionRate:  { type: Number, default: 1 },  // 1% from Buyer
  sellerCommissionRate: { type: Number, default: 1 },  // 1% from Seller
  buyerCommission:      { type: Number, default: 0 },  // 1% added to buyer total
  sellerCommission:     { type: Number, default: 0 },  // 1% deducted from seller payout
  totalCommission:      { type: Number, default: 0 },  // total commission given to Admin (2%)
  totalBuyerPayable:    { type: Number },              // materialTotal + buyerCommission
  sellerPayout:         { type: Number },              // materialTotal - sellerCommission

  // ── Advance & Balance Payment Architecture ──
  advancePercentage:    { type: Number, default: 10 },
  advanceAmount:        { type: Number, default: 0 },
  buyerBalanceAmount:   { type: Number, default: 0 },
  sellerAdvanceAmount:  { type: Number, default: 0 },
  sellerBalanceAmount:  { type: Number, default: 0 },
  advancePaid:          { type: Boolean, default: false },
  advancePaidAt:        { type: Date },
  advancePaymentMethod: { type: String, enum: ['upi', 'bank_transfer', 'cash', 'none'], default: 'none' },
  advanceDetails: {
    provider:             { type: String },
    transactionReference: { type: String },
    paidAt:               { type: Date },
    isConfirmed:          { type: Boolean, default: false },
    confirmedAt:          { type: Date },
    evidenceUrl:          { type: String },
    notes:                { type: String },
    bankDetails: {
      bankName:     { type: String },
      transferType: { type: String },
      utr:          { type: String },
    },
    cashDetails: {
      amountGiven:  { type: Number },
      handedOverTo: { type: String },
      notes:        { type: String },
    },
  },

  remainingBalance:     { type: Number, default: 0 },
  balancePaid:          { type: Boolean, default: false },
  balancePaidAt:        { type: Date },
  balancePaymentMethod: { type: String, enum: ['upi', 'bank_transfer', 'cash', 'none'], default: 'none' },
  balanceDetails: {
    provider:             { type: String },
    transactionReference: { type: String },
    paidAt:               { type: Date },
    isConfirmed:          { type: Boolean, default: false },
    confirmedAt:          { type: Date },
    evidenceUrl:          { type: String },
    notes:                { type: String },
    bankDetails: {
      bankName:     { type: String },
      transferType: { type: String },
      utr:          { type: String },
    },
    cashDetails: {
      amountGiven:  { type: Number },
      handedOverTo: { type: String },
      notes:        { type: String },
    },
  },

  // ── Order Lifecycle Status ──
  // ORDER_PLACED → ACCEPTED → PICKUP_SCHEDULED → COLLECTED → WEIGHT_VERIFIED → PAYMENT_PENDING → COMPLETED (or CANCELLED)
  orderStatus: {
    type: String,
    enum: [
      'ORDER_PLACED',
      'ACCEPTED',
      'PICKUP_SCHEDULED',
      'COLLECTED',
      'WEIGHT_VERIFIED',
      'PAYMENT_PENDING',
      'COMPLETED',
      'CANCELLED',
    ],
    default: 'ORDER_PLACED',
    index: true,
  },

  // ── Payment Status ──
  // PENDING → PROCESSING → PAID (or CASH_RECEIVED) [or FAILED, REFUNDED]
  paymentStatus: {
    type: String,
    enum: [
      'PENDING',
      'PROCESSING',
      'PAID',
      'FAILED',
      'CASH_RECEIVED',
      'REFUNDED',
      // Legacy compatibility values
      'advance_pending',
      'advance_paid',
      'weighment_pending',
      'balance_pending',
      'balance_verification_pending',
      'completed',
      'payment_failed',
      'disputed',
      'cancelled',
    ],
    default: 'PENDING',
    index: true,
  },

  // ── Payment Method & Provider ──
  paymentMethod: {
    type: String,
    enum: ['upi', 'bank_transfer', 'cash', 'none'],
    default: 'none',
  },
  paymentProvider: {
    type: String,
    enum: ['razorpay', 'bank_imps_neft', 'cash_in_hand', 'simulated', 'none'],
    default: 'none',
  },

  // ── Detailed Payment Telemetry ──
  paymentDetails: {
    provider:             { type: String }, // 'razorpay' | 'bank_imps_neft' | 'cash_in_hand'
    transactionReference: { type: String, trim: true }, // UTR, IMPS/NEFT ref, or Razorpay payment ID
    razorpayOrderId:      { type: String, index: true },
    razorpayPaymentId:    { type: String, index: true },
    razorpaySignature:    { type: String, select: false },
    upiApp:               { type: String }, // 'gpay', 'phonepe', 'paytm', 'bhim', 'other'
    bankDetails: {
      bankName:      { type: String },
      accountNumber: { type: String },
      ifsc:          { type: String },
      accountHolder: { type: String },
      transferType:  { type: String, enum: ['IMPS', 'NEFT', 'RTGS', 'Direct'] },
    },
    cashDetails: {
      amountGiven:  { type: Number },
      handedOverTo: { type: String },
      notes:        { type: String },
    },
    evidenceUrl:  { type: String }, // Receipt or payment screenshot
    paidAt:       { type: Date },
    isSimulated:  { type: Boolean, default: false }, // Explicit indicator for test/simulated payment
  },

  // ── Party Confirmation Flags (Derived & Persisted via Reconciler) ──
  confirmedByBuyer:  { type: Boolean, default: false },
  confirmedBySeller: { type: Boolean, default: false },

  // ── Seller Payment Receipt Confirmation (Cash / Bank Transfer / Dual Verification) ──
  sellerConfirmation: {
    isConfirmed:   { type: Boolean, default: false },
    confirmedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    confirmedAt:   { type: Date },
    receiptNotes:  { type: String },
    disputeReason: { type: String },
  },

  // ── Physical Pickup & Weighment Verification ──
  pickupDetails: {
    scheduledDate: { type: Date },
    pickupAddress: { type: String },
    notes:         { type: String },
    collectedAt:   { type: Date },
    collectedBy:   { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },

  weightVerificationStatus: {
    type: String,
    enum: ['awaiting_weight', 'weight_submitted', 'weight_confirmed', 'weight_disputed', 'admin_review'],
    default: 'awaiting_weight',
    index: true,
  },
  weighmentEvidence:       { type: String },
  weightSubmittedAt:       { type: Date },
  weightSubmittedBy:       { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  weightConfirmedAt:       { type: Date },
  weightConfirmedBy:       { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  originalListedQuantity:  { type: Number },
  pickupStatus:            { type: String },
  remainingBalance:        { type: Number },
  excessAdvanceReview:     { type: Boolean, default: false },
  excessAdvanceAmount:     { type: Number, default: 0 },

  weightVerification: {
    actualWeight: { type: Number },
    unit:         { type: String, default: 'kg' },
    slipUrl:      { type: String },
    notes:        { type: String },
    submittedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    submittedAt:  { type: Date },
    confirmedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    confirmedAt:  { type: Date },
    isVerified:   { type: Boolean, default: false },
  },

  // ── Dispute Details (if weight or payment is disputed) ──
  dispute: {
    isDisputed:        { type: Boolean, default: false },
    reason:            { type: String },
    evidence:          { type: String },
    disputedBy:        { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    disputedAt:        { type: Date },
    sellerResponse:    { type: String },
    sellerEvidence:    { type: String },
    sellerRespondedAt: { type: Date },
    adminResolution:   { type: mongoose.Schema.Types.Mixed },
    status:            { type: String, enum: ['none', 'open', 'seller_responded', 'admin_review', 'resolved'], default: 'none' },
  },

  // ── Excess Advance Refund / Credit Workflow ──
  refund: {
    isRefundRequired: { type: Boolean, default: false },
    amount:           { type: Number, default: 0 },
    status:           { type: String, enum: ['none', 'pending', 'processed', 'credited'], default: 'none' },
    method:           { type: String, enum: ['none', 'upi', 'bank_transfer', 'credit_adjustment'], default: 'none' },
    reference:        { type: String, trim: true },
    notes:            { type: String, trim: true },
    processedBy:      { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    processedAt:      { type: Date },
  },

  // ── Scrap Quality Verification & Price Adjustment Module ──
  qualityVerification: {
    status: {
      type: String,
      enum: [
        'quality_check_pending',
        'no_issue_reported',
        'dispute_open',
        'seller_response_pending',
        'seller_accepted',
        'seller_rejected',
        'admin_review',
        'adjustment_approved',
        'adjustment_rejected',
        'quality_verified',
      ],
      default: 'quality_check_pending',
    },
    originalListing: {
      imageUrl:     { type: String },
      imageUrls:    [{ type: String }],
      materialName: { type: String },
      materialType: { type: String },
      category:     { type: String },
      grade:        { type: String },
      description:  { type: String },
      capturedAt:   { type: Date },
    },
    actualImages: [
      {
        url:        { type: String, required: true },
        publicId:   { type: String },
        uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        uploadedAt: { type: Date, default: Date.now },
        caption:    { type: String, trim: true },
        isPrimary:  { type: Boolean, default: false },
      },
    ],
    reportedIssues: [{ type: String }],
    buyerComments:  { type: String, trim: true },
    aiAnalysis: {
      available:   { type: Boolean, default: false },
      provider:    { type: String },
      summary:     { type: String },
      findings:    [{ type: String }],
      disclaimer:  { type: String },
      generatedAt: { type: Date },
    },
    reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reportedAt: { type: Date },
    sellerResponse: {
      action:              { type: String, enum: ['none', 'accepted', 'rejected', 'proposed_adjustment'], default: 'none' },
      explanation:         { type: String, trim: true },
      proposedDeduction:   { type: Number, default: 0 },
      proposedFinalAmount: { type: Number },
      respondedBy:         { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      respondedAt:         { type: Date },
    },
    buyerProposalResponse: {
      action:      { type: String, enum: ['none', 'accepted', 'rejected'], default: 'none' },
      notes:       { type: String, trim: true },
      respondedAt: { type: Date },
    },
    escalatedBy:      { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    escalatedAt:      { type: Date },
    escalationReason: { type: String, trim: true },
    adminDecision: {
      decision:            { type: String, enum: ['none', 'approve_adjustment', 'reject_dispute', 'custom_adjustment'], default: 'none' },
      explanation:         { type: String, trim: true },
      approvedDeduction:   { type: Number, default: 0 },
      approvedFinalAmount: { type: Number },
      decidedBy:           { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      decidedAt:           { type: Date },
    },
    financialAdjustment: {
      originalWinningBid:        { type: Number },
      originalTransactionAmount: { type: Number },
      physicalVerifiedWeight:    { type: Number },
      requestedDeduction:        { type: Number, default: 0 },
      proposedDeduction:         { type: Number, default: 0 },
      approvedDeduction:         { type: Number, default: 0 },
      deductionReason:           { type: String, trim: true },
      approvedFinalAmount:       { type: Number },
      approvalMethod:            { type: String, enum: ['none', 'buyer_seller_agreed', 'admin_resolved'], default: 'none' },
      approvedBy:                { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      approvedAt:                { type: Date },
    },
    verifiedNoIssueBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    verifiedNoIssueAt: { type: Date },
    auditTrail: [
      {
        action:      { type: String },
        statusFrom:  { type: String },
        statusTo:    { type: String },
        performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        role:        { type: String },
        amount:      { type: Number },
        deduction:   { type: Number },
        notes:       { type: String },
        timestamp:   { type: Date, default: Date.now },
      },
    ],
  },

  // ── Seller Rating Snapshot (1 rating per completed transaction) ──
  sellerRating: {
    reviewId: { type: mongoose.Schema.Types.ObjectId, ref: 'Review' },
    rating:   { type: Number, min: 1, max: 5 },
    review:   { type: String, trim: true },
    ratedBy:  { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    ratedAt:  { type: Date },
  },

  // ── Seller Bank & UPI Preferences Snapshot at deal time ──
  sellerPaymentInfo: {
    preferredMethod:   { type: String },
    businessName:      { type: String },
    accountHolderName: { type: String },
    upiId:             { type: String },
    upiQrCodeUrl:      { type: String },
    bankName:          { type: String },
    accountNumber:     { type: String },
    ifscCode:          { type: String },
  },

  weightAuditTrail: [
    {
      action:      { type: String },
      performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      role:        { type: String },
      weight:      { type: Number },
      evidence:    { type: String },
      notes:       { type: String },
      timestamp:   { type: Date, default: Date.now },
    }
  ],

  completedAt: { type: Date },
}, { timestamps: true })

// Auto-generate human-friendly order ID (e.g. ORD-2026-89421) and reconcile canonical financials
transactionSchema.pre('save', function (next) {
  if (!this.orderId) {
    const randomSuffix = Math.floor(10000 + Math.random() * 90000)
    const year = new Date().getFullYear()
    this.orderId = `ORD-${year}-${randomSuffix}`
  }

  // Sync aliases
  if (this.ratePerKg && !this.bidAmount) this.bidAmount = this.ratePerKg
  if (this.bidAmount && !this.ratePerKg) this.ratePerKg = this.bidAmount
  if (this.verifiedWeight && !this.finalWeighment) this.finalWeighment = this.verifiedWeight
  if (this.finalWeighment && !this.verifiedWeight) this.verifiedWeight = this.finalWeighment
  if (this.initialQuantity && !this.quantity) this.quantity = this.initialQuantity
  if (this.quantity && !this.initialQuantity) this.initialQuantity = this.quantity

  // Never keep premature verifiedWeight/finalWeighment when weight hasn't been submitted/confirmed
  if (
    (!this.weightVerificationStatus || this.weightVerificationStatus === 'awaiting_weight') &&
    !this.weightSubmittedAt &&
    !this.weightConfirmedAt &&
    (this.verifiedWeight || this.finalWeighment)
  ) {
    this.verifiedWeight = null
    this.finalWeighment = null
  }

  const r = reconcileTransaction(this, {
    advancePercentage: this.advancePercentage || 10,
    buyerCommission: this.buyerCommissionRate !== undefined ? this.buyerCommissionRate : 1,
    sellerCommission: this.sellerCommissionRate !== undefined ? this.sellerCommissionRate : 1,
  })

  this.materialTotal = r.scrapValue
  this.finalAmount = r.scrapValue
  this.totalAmount = r.scrapValue

  this.buyerCommissionRate = r.buyerCommissionRate
  this.sellerCommissionRate = r.sellerCommissionRate
  this.buyerCommission = r.buyerCommission
  this.sellerCommission = r.sellerCommission
  this.totalCommission = r.totalCommission
  this.totalBuyerPayable = r.totalBuyerPayable
  this.sellerPayout = r.sellerPayout

  this.advancePercentage = r.advancePercentage
  this.advanceAmount = r.buyerAdvanceAmount
  this.buyerBalanceAmount = r.buyerBalanceAmount
  this.sellerAdvanceAmount = r.sellerAdvanceAmount
  this.sellerBalanceAmount = r.sellerBalanceAmount
  this.remainingBalance = r.buyerOutstandingBalance

  this.confirmedByBuyer = r.confirmations.confirmedByBuyer
  this.confirmedBySeller = r.confirmations.confirmedBySeller
  this.excessAdvanceReview = r.excessAdvanceAmount > 0
  this.excessAdvanceAmount = r.excessAdvanceAmount

  if (r.excessAdvanceAmount > 0) {
    if (!this.refund || this.refund.status === 'none') {
      this.refund = {
        isRefundRequired: true,
        amount: r.excessAdvanceAmount,
        status: 'pending',
        method: 'none',
        notes: 'Advance already paid exceeds revised payable amount.',
      }
    } else {
      this.refund.isRefundRequired = true
      this.refund.amount = r.excessAdvanceAmount
    }
  }

  if (!this.receiptNumber && r.isCompleted) {
    const randomSuffix = Math.floor(10000 + Math.random() * 90000)
    const year = new Date().getFullYear()
    this.receiptNumber = `RCP-${year}-${randomSuffix}`
  }

  next()
})

transactionSchema.index({ buyer: 1, createdAt: -1 })
transactionSchema.index({ seller: 1, createdAt: -1 })

module.exports = mongoose.model('Transaction', transactionSchema)
