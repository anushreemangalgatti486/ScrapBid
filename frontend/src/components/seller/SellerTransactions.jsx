import React, { useEffect, useState, useCallback, useMemo } from 'react'
import {
  CreditCard,
  CheckCircle2,
  Scale,
  Clock,
  XCircle,
  AlertTriangle,
  ShieldCheck,
  Upload,
  FileText,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  ArrowRight,
  History,
  Info,
  Loader2,
  FileCheck,
  Printer,
  Banknote,
  Smartphone,
  Building,
  Check
} from 'lucide-react'
import { transactionsAPI, paymentAPI } from '../../services/api'
import { format } from 'date-fns'
import toast from 'react-hot-toast'
import EvidenceModal from '../common/EvidenceModal'
import { getImageUrl } from '../../utils/imageUrl'
import { getReconciled } from '../../utils/reconciledTransaction'
import TransactionReceiptModal from '../common/TransactionReceiptModal'
import QualityVerificationPanel from '../common/QualityVerificationPanel'
import { SellerRatingBadge } from '../common/SellerRatingSection'
import AnimatedText from '../ui/animated-text'
import './SellerComponents.css'

/* ── Status badge color mappings (matches unified backend states) ── */
const ORDER_STATUS_CONFIG = {
  ORDER_PLACED: {
    label: 'Order Placed · Awaiting Advance',
    badge: 'badge-amber',
    desc: 'Auction won. Buyer must pay advance deposit before pickup is authorized.',
  },
  ACCEPTED: {
    label: 'Order Accepted · Awaiting Advance',
    badge: 'badge-blue',
    desc: 'Order accepted. Awaiting buyer advance payment to schedule collection.',
  },
  ADVANCE_VERIFICATION_PENDING: {
    label: 'Advance Submitted · Confirm Receipt',
    badge: 'badge-amber',
    desc: 'Buyer submitted advance payment. Confirm receipt to authorize pickup.',
  },
  PICKUP_SCHEDULED: {
    label: 'Advance Received · Pickup Scheduled',
    badge: 'badge-blue',
    desc: 'Advance payment received. Scrap collection authorized at yard.',
  },
  COLLECTED: {
    label: 'Scrap Collected · Weighment Ready',
    badge: 'badge-purple',
    desc: 'Scrap collected. Record net measured scale weight below.',
  },
  WEIGHT_VERIFIED: {
    label: 'Weight Submitted',
    badge: 'badge-blue',
    desc: 'Weight submitted. Awaiting buyer confirmation.',
  },
  DISPUTED: {
    label: 'Weight Disputed · Admin Review',
    badge: 'badge-red',
    desc: 'Buyer disputed weight. Admin reviewing evidence.',
  },
  PAYMENT_PENDING: {
    label: 'Awaiting Balance Payment',
    badge: 'badge-amber',
    desc: 'Weight confirmed. Awaiting buyer to settle remaining balance.',
  },
  BALANCE_VERIFICATION_PENDING: {
    label: 'Balance Submitted · Confirm Receipt',
    badge: 'badge-amber',
    desc: 'Buyer submitted remaining balance. Confirm receipt to complete order.',
  },
  PAYMENT_FAILED: {
    label: 'Payment Disputed / Failed',
    badge: 'badge-red',
    desc: 'Payment flagged or failed. Awaiting buyer retry.',
  },
  COMPLETED: {
    label: 'Completed & Fully Settled',
    badge: 'badge-green',
    desc: 'All payments received and verified. Net payout reconciled and receipt generated.',
  },
  CANCELLED: {
    label: 'Cancelled',
    badge: 'badge-gray',
    desc: 'Transaction cancelled.',
  },
}

function fmtINR(val) {
  if (val === undefined || val === null || isNaN(val)) return '—'
  return `₹${Math.round(val).toLocaleString('en-IN')}`
}

export default function SellerTransactions({ setTitle }) {
  useEffect(() => setTitle('Transactions'), [setTitle])
  const [txns, setTxns] = useState([])
  const [loading, setLoading] = useState(true)
  const [acting, setActing] = useState(null)
  const [expanded, setExpanded] = useState(null)
  const [filterTab, setFilterTab] = useState('all') // 'all' | 'action_needed' | 'weighment' | 'confirm_payment' | 'completed'

  // Weighment form states per transaction
  const [weighmentInput, setWeighmentInput] = useState({})
  const [weighmentErrors, setWeighmentErrors] = useState({})
  const [weighmentFiles, setWeighmentFiles] = useState({})
  const [weighmentNotes, setWeighmentNotes] = useState({})

  // Dispute response states
  const [disputeResponse, setDisputeResponse] = useState({})
  const [disputeFiles, setDisputeFiles] = useState({})
  const [revisedWeight, setRevisedWeight] = useState({})

  // Modals state
  const [evidenceModal, setEvidenceModal] = useState({ isOpen: false, title: '', url: '', notes: '' })
  const [receiptModalTx, setReceiptModalTx] = useState(null)

  const loadTxns = useCallback(() => {
    setLoading(true)
    transactionsAPI.getMine()
      .then(r => {
        const list = r.data.transactions || []
        setTxns(list)
        // Auto-expand actionable card
        const actionable = list.find(t =>
          t.paymentStatus === 'PROCESSING' ||
          t.orderStatus === 'ORDER_PLACED' ||
          t.orderStatus === 'COLLECTED' ||
          t.weightVerificationStatus === 'weight_disputed'
        )
        if (actionable) setExpanded(prev => prev || actionable._id)
      })
      .catch(() => setTxns([]))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => { loadTxns() }, [loadTxns])

  // Real-time socket events
  useEffect(() => {
    const handler = (e) => {
      if (['payment', 'transaction', 'weight', 'dispute', 'order'].includes(e.detail?.type)) {
        loadTxns()
      }
    }
    window.addEventListener('sb:notification', handler)
    return () => window.removeEventListener('sb:notification', handler)
  }, [loadTxns])

  /* ── 1. Accept Order ── */
  const handleAcceptOrder = async (tx) => {
    setActing(tx._id)
    try {
      await transactionsAPI.accept(tx._id)
      toast.success('Order accepted! You can now coordinate pickup and record weighment.')
      loadTxns()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to accept order')
    } finally {
      setActing(null)
    }
  }

  /* ── 2. Mark Scrap Collected ── */
  const handleCollect = async (tx) => {
    setActing(tx._id)
    try {
      await transactionsAPI.collect(tx._id)
      toast.success('Scrap collected at yard. Weighbridge entry is now active.')
      loadTxns()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to record scrap collection')
    } finally {
      setActing(null)
    }
  }

  /* ── 3. Submit Measured Scale Weight ── */
  const handleSubmitWeight = async (tx) => {
    const rawW = weighmentInput[tx._id]
    const w = Number(rawW)
    if (rawW === undefined || rawW === null || String(rawW).trim() === '' || isNaN(w) || w <= 0) {
      const msg = 'Please enter a valid positive measured scale weight'
      setWeighmentErrors(prev => ({ ...prev, [tx._id]: msg }))
      toast.error(msg)
      return
    }
    setWeighmentErrors(prev => ({ ...prev, [tx._id]: '' }))

    setActing(tx._id)
    try {
      const formData = new FormData()
      formData.append('weighment', w)
      if (weighmentNotes[tx._id]) formData.append('notes', weighmentNotes[tx._id])
      if (weighmentFiles[tx._id]) formData.append('evidence', weighmentFiles[tx._id])

      await transactionsAPI.submitWeight(tx._id, formData)
      toast.success(`Weight of ${w} ${tx.unit || 'kg'} submitted! Buyer prompted to verify.`)
      loadTxns()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit weighment')
    } finally {
      setActing(null)
    }
  }

  /* ── 4. Respond to Buyer Dispute ── */
  const handleRespondDispute = async (tx) => {
    const resp = disputeResponse[tx._id]
    if (!resp || !resp.trim()) {
      toast.error('Please enter an explanation to the buyer dispute.')
      return
    }

    setActing(tx._id)
    try {
      const formData = new FormData()
      formData.append('response', resp.trim())
      if (revisedWeight[tx._id] && !isNaN(revisedWeight[tx._id]) && +revisedWeight[tx._id] > 0) {
        formData.append('revisedWeight', Number(revisedWeight[tx._id]))
      }
      if (disputeFiles[tx._id]) {
        formData.append('evidence', disputeFiles[tx._id])
      }

      await transactionsAPI.respondDispute(tx._id, formData)
      toast.success('Dispute response submitted. ScrapBid administrator is reviewing.')
      loadTxns()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit dispute response')
    } finally {
      setActing(null)
    }
  }

  /* ── 5. Confirm Receipt of Payment (Cash or Bank Transfer) ── */
  const handleConfirmPaymentReceived = async (tx) => {
    const r = getReconciled(tx)
    const isAdvance = r.isAdvanceSubmittedAwaitingSeller || !r.isAdvancePaidVerified
    const method = (isAdvance ? tx.advancePaymentMethod : tx.balancePaymentMethod || tx.paymentMethod || 'FUNDS').toUpperCase()
    const buyerTransferredAmt = isAdvance ? r.buyerAdvanceAmount : r.buyerBalanceAmount
    const sellerShareAmt = isAdvance ? r.sellerAdvanceAmount : r.sellerBalanceAmount
    const buyerName = tx.buyer?.businessName || tx.buyer?.name || 'Buyer'

    const confirmMsg = isAdvance
      ? `Confirm receipt of ${r.advancePercentage}% Advance Payment of ₹${buyerTransferredAmt.toLocaleString('en-IN')} (Seller share: ₹${sellerShareAmt.toLocaleString('en-IN')}) via ${method} from buyer ${buyerName}? This will authorize scrap collection and pickup.`
      : `Confirm receipt of Remaining Balance Settlement of ₹${buyerTransferredAmt.toLocaleString('en-IN')} (Seller net share: ₹${sellerShareAmt.toLocaleString('en-IN')}) via ${method} from buyer ${buyerName}? This will mark the order as Completed and issue the final receipt.`

    if (!window.confirm(confirmMsg)) {
      return
    }

    setActing(tx._id)
    try {
      await paymentAPI.confirmPayment({
        transactionId: tx._id,
        action: 'confirm',
      })
      toast.success(isAdvance ? `${r.advancePercentage}% Advance confirmed! Scrap collection authorized.` : `Balance payment confirmed! Deal completed. Net payout: ₹${r.sellerPayout.toLocaleString('en-IN')}.`)
      loadTxns()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to confirm payment')
    } finally {
      setActing(null)
    }
  }

  // Filter transactions strictly using backend reconciled state
  const isSellerActionRequired = (t) => {
    const r = getReconciled(t)
    if (!r || r.isCompleted || r.unifiedStatus === 'CANCELLED') return false
    return (
      r.isAdvanceSubmittedAwaitingSeller ||
      r.isBalanceSubmittedAwaitingSeller ||
      r.unifiedStatus === 'ORDER_PLACED' ||
      r.unifiedStatus === 'PICKUP_SCHEDULED' ||
      (r.unifiedStatus === 'COLLECTED' && !r.isWeightSubmitted && !r.isWeightConfirmed) ||
      r.isWeightDisputed
    )
  }

  const filteredTxns = useMemo(() => {
    if (filterTab === 'action_needed') {
      return txns.filter(isSellerActionRequired)
    }
    if (filterTab === 'weighment') {
      return txns.filter(t => {
        const r = getReconciled(t)
        return r && !r.isCompleted && ['ACCEPTED', 'PICKUP_SCHEDULED', 'COLLECTED', 'WEIGHT_VERIFIED'].includes(r.unifiedStatus)
      })
    }
    if (filterTab === 'confirm_payment') {
      return txns.filter(t => {
        const r = getReconciled(t)
        return r?.isAdvanceSubmittedAwaitingSeller || r?.isBalanceSubmittedAwaitingSeller
      })
    }
    if (filterTab === 'completed') {
      return txns.filter(t => getReconciled(t)?.isCompleted)
    }
    return txns
  }, [txns, filterTab])

  // Count metrics for tabs
  const actionNeededCount = useMemo(() => txns.filter(isSellerActionRequired).length, [txns])
  const confirmPaymentCount = useMemo(() => txns.filter(t => {
    const r = getReconciled(t)
    return r?.isAdvanceSubmittedAwaitingSeller || r?.isBalanceSubmittedAwaitingSeller
  }).length, [txns])
  const completedCount = useMemo(() => txns.filter(t => getReconciled(t)?.isCompleted).length, [txns])

  if (loading) return <div className="skeleton" style={{ height: 320, borderRadius: 'var(--radius-xl)' }} />

  return (
    <div style={{ maxWidth: 1100, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* ── Page Header ── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 16 }}>
        <div>
          <AnimatedText
            text="Seller Sales & Weighment Center"
            className="text-2xl lg:text-3xl font-extrabold text-slate-900 tracking-tight mb-1"
            animationType="words"
            staggerDelay={0.06}
            duration={0.6}
          />
          <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', margin: 0 }}>
            Accept purchase orders, record physical net weight, confirm buyer payments (UPI/Bank/Cash), and generate receipts.
          </p>
        </div>

        {/* Tab Filters */}
        <div style={{ display: 'flex', gap: 8, background: 'var(--bg-secondary)', padding: 4, borderRadius: 12, border: '1px solid var(--border-light)' }}>
          <button
            className={`btn btn-sm ${filterTab === 'all' ? 'btn-primary' : 'btn-ghost'}`}
            style={filterTab === 'all' ? { background: '#166534', borderColor: '#166534' } : {}}
            onClick={() => setFilterTab('all')}
          >
            All Orders ({txns.length})
          </button>
          <button
            className={`btn btn-sm ${filterTab === 'action_needed' ? 'btn-primary' : 'btn-ghost'}`}
            style={filterTab === 'action_needed' ? { background: '#166534', borderColor: '#166534' } : (actionNeededCount > 0 ? { border: '1px solid #166534', color: '#166534', fontWeight: 700 } : {})}
            onClick={() => setFilterTab('action_needed')}
          >
            Action Needed ({actionNeededCount})
          </button>
          <button
            className={`btn btn-sm ${filterTab === 'confirm_payment' ? 'btn-primary' : 'btn-ghost'}`}
            style={filterTab === 'confirm_payment' ? { background: '#166534', borderColor: '#166534' } : (confirmPaymentCount > 0 ? { border: '1px solid #d97706', color: '#d97706', fontWeight: 700 } : {})}
            onClick={() => setFilterTab('confirm_payment')}
          >
            Confirm Payment ({confirmPaymentCount})
          </button>
          <button
            className={`btn btn-sm ${filterTab === 'completed' ? 'btn-primary' : 'btn-ghost'}`}
            style={filterTab === 'completed' ? { background: '#166534', borderColor: '#166534' } : {}}
            onClick={() => setFilterTab('completed')}
          >
            Completed ({completedCount})
          </button>
        </div>
      </div>

      {/* ── Action Needed Alert Banner ── */}
      {actionNeededCount > 0 && filterTab !== 'completed' && (
        <div
          style={{
            background: 'linear-gradient(135deg, rgba(22, 101, 52, 0.1) 0%, rgba(21, 128, 61, 0.05) 100%)',
            border: '1.5px solid #86efac',
            borderRadius: 12,
            padding: '16px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: '50%',
                background: '#166534',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Scale size={20} />
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#14532d' }}>
                Action Needed: {actionNeededCount} order{actionNeededCount > 1 ? 's require' : ' requires'} seller action
              </div>
              <div style={{ fontSize: '0.825rem', color: '#166534' }}>
                Accept purchase orders, submit net measured scale weights, or confirm received payments to finalize orders.
              </div>
            </div>
          </div>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => setFilterTab('action_needed')}
            style={{ fontWeight: 700, borderColor: '#166534', color: '#166534' }}
          >
            View Actions
          </button>
        </div>
      )}

      {/* ── Orders List ── */}
      {filteredTxns.length === 0 ? (
        <div className="card empty-state" style={{ padding: 48, textAlign: 'center' }}>
          <div className="empty-state-icon" style={{ margin: '0 auto 16px' }}><CreditCard size={36} /></div>
          <h3 style={{ marginBottom: 6 }}>No orders found</h3>
          <p style={{ color: 'var(--text-muted)' }}>
            Sales orders will appear here as buyers win your scrap material auctions.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {filteredTxns.map(tx => {
            const open = expanded === tx._id
            const r = getReconciled(tx)
            const orderCfg = ORDER_STATUS_CONFIG[r.unifiedStatus] || ORDER_STATUS_CONFIG.ORDER_PLACED
            const isCompleted = r.isCompleted
            const isConfirmingAdvance = r.isAdvanceSubmittedAwaitingSeller
            const isConfirmingBalance = r.isBalanceSubmittedAwaitingSeller
            const isPaymentProcessing = isConfirmingAdvance || isConfirmingBalance
            const isWeightSubmitted = r.isWeightSubmitted
            const isWeightConfirmed = r.isWeightConfirmed
            const isWeightDisputed = r.isWeightDisputed
            const unit = tx.unit || 'kg'
            const ratePerKg = r.ratePerKg
            const initialQty = r.initialQuantity
            const verifiedWeight = r.effectiveWeight
            const materialTotal = r.scrapValue
            const sellerCommissionRate = r.sellerCommissionRate
            const sellerCommission = r.sellerCommission
            const sellerPayout = r.sellerPayout
            const advancePct = r.advancePercentage
            const advancePaid = r.isAdvancePaidVerified
            const sellerAdvanceAmount = r.sellerAdvanceAmount
            const sellerBalanceAmount = r.sellerBalanceAmount
            const sellerRemainingReceivable = r.sellerRemainingReceivable
            const buyerAdvanceAmount = r.buyerAdvanceAmount
            const buyerBalanceAmount = r.buyerBalanceAmount
            const orderId = tx.orderId || `ORD-${new Date().getFullYear()}-${String(tx._id).slice(-5).toUpperCase()}`

            return (
              <div
                key={tx._id}
                className="card"
                style={{
                  padding: 0,
                  overflow: 'hidden',
                  border: isPaymentProcessing
                    ? '1.5px solid #d97706'
                    : isCompleted
                    ? '1.5px solid #86efac'
                    : isWeightDisputed
                    ? '1.5px solid #ef4444'
                    : '1px solid var(--border-light)',
                  boxShadow: '0 2px 8px rgba(0,0,0,0.04)',
                }}
              >
                {/* ── Summary Header Row ── */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '16px 20px',
                    cursor: 'pointer',
                    background: isPaymentProcessing ? 'rgba(245, 158, 11, 0.05)' : isCompleted ? '#f0fdf4' : 'var(--bg-card)',
                  }}
                  onClick={() => setExpanded(open ? null : tx._id)}
                  title="Click to view details"
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, flex: 1 }}>
                    <div
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 10,
                        background: isCompleted ? '#dcfce7' : isPaymentProcessing ? '#fef3c7' : '#f1f5f9',
                        color: isCompleted ? '#166534' : isPaymentProcessing ? '#d97706' : '#2563eb',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      <Scale size={22} />
                    </div>

                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 2 }}>
                        <span className={`badge ${orderCfg.badge}`}>
                          {r.statusLabel || orderCfg.label}
                        </span>
                        <span
                          style={{
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            padding: '2px 8px',
                            borderRadius: 6,
                            background: isCompleted ? '#dcfce7' : isPaymentProcessing ? '#fef3c7' : advancePaid ? '#dbeafe' : '#f1f5f9',
                            color: isCompleted ? '#166534' : isPaymentProcessing ? '#b45309' : advancePaid ? '#1e40af' : '#64748b',
                          }}
                        >
                          {r.paymentStatusLabel}
                        </span>
                        <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', fontFamily: 'monospace' }}>
                          {orderId}
                        </span>
                      </div>

                      <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                        {tx.material?.name || 'Scrap Material Lot'}
                      </h3>

                      <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)', marginTop: 4, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        <span>Buyer: <strong>{tx.buyer?.businessName || tx.buyer?.name || 'Verified Buyer'}</strong></span>
                        <span>•</span>
                        <span>Rate: <strong>₹{ratePerKg}/{unit}</strong></span>
                        <span>•</span>
                        <span>{r.hasVerifiedOrSubmittedWeight ? `Verified: ${verifiedWeight} ${unit}` : `Lot: ${initialQty} ${unit}`}</span>
                      </div>
                    </div>
                  </div>

                  {/* Header Right Actions */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexShrink: 0 }}>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                        {isCompleted ? 'Seller Net Payout' : r.hasVerifiedOrSubmittedWeight ? 'Verified Seller Net Payout' : 'Est. Seller Net Payout'}
                      </div>
                      <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#166534' }}>
                        {fmtINR(sellerPayout)}
                      </div>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                        Scrap {fmtINR(materialTotal)} − {sellerCommissionRate}% Fee ({fmtINR(sellerCommission)})
                      </div>
                    </div>

                    {/* Quick Action Button in Header */}
                    {r.unifiedStatus === 'ORDER_PLACED' ? (
                      <button
                        className="btn btn-primary btn-sm"
                        style={{ background: '#166534', borderColor: '#166534', fontWeight: 700 }}
                        onClick={(e) => {
                          e.stopPropagation()
                          handleAcceptOrder(tx)
                        }}
                        disabled={acting === tx._id}
                      >
                        {acting === tx._id ? <Loader2 size={14} className="sb-spin" /> : <Check size={14} />}
                        Accept Order
                      </button>
                    ) : (r.unifiedStatus === 'COLLECTED' && !isWeightSubmitted && !isWeightConfirmed && !isCompleted) || isWeightDisputed ? (
                      <button
                        className="btn btn-primary btn-sm"
                        style={{ background: '#166534', borderColor: '#166534', fontWeight: 700 }}
                        onClick={(e) => {
                          e.stopPropagation()
                          setExpanded(tx._id)
                        }}
                      >
                        <Scale size={14} /> {isWeightDisputed ? 'Revise Weight' : 'Enter Scale Weight'}
                      </button>
                    ) : isPaymentProcessing ? (
                      <button
                        className="btn btn-primary btn-sm"
                        style={{ background: '#d97706', borderColor: '#d97706', fontWeight: 800 }}
                        onClick={(e) => {
                          e.stopPropagation()
                          handleConfirmPaymentReceived(tx)
                        }}
                        disabled={acting === tx._id}
                      >
                        {acting === tx._id ? <Loader2 size={14} className="sb-spin" /> : <CheckCircle2 size={14} />}
                        Confirm {fmtINR(isConfirmingAdvance ? buyerAdvanceAmount : buyerBalanceAmount)}
                      </button>
                    ) : isCompleted ? (
                      <button
                        className="btn btn-secondary btn-sm"
                        style={{ fontWeight: 700 }}
                        onClick={(e) => {
                          e.stopPropagation()
                          setReceiptModalTx(tx)
                        }}
                      >
                        <FileText size={14} color="#166534" /> View Receipt
                      </button>
                    ) : null}

                    <button
                      className="btn btn-ghost btn-icon"
                      style={{ color: 'var(--text-muted)' }}
                      aria-label="Toggle details"
                    >
                      {open ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
                    </button>
                  </div>
                </div>

                {/* ── Expanded Content ── */}
                {open && (
                  <div style={{ borderTop: '1px solid var(--border-light)', padding: '20px', background: 'var(--bg-secondary)' }}>
                    {/* Stepper */}
                    <div
                      className="sb-resp-grid-6"
                      style={{
                        marginBottom: 20,
                        background: '#ffffff',
                        padding: '14px 16px',
                        borderRadius: 12,
                        border: '1px solid var(--border-light)',
                      }}
                    >
                      {[
                        { title: '1. Placed', done: true },
                        { title: `2. ${advancePct}% Advance`, done: advancePaid || r.isLegacyPaidVerified },
                        { title: '3. Collected', done: ['COLLECTED', 'WEIGHT_VERIFIED', 'PAYMENT_PENDING', 'BALANCE_VERIFICATION_PENDING', 'COMPLETED'].includes(r.unifiedStatus) },
                        { title: '4. Weight Verified', done: isWeightConfirmed || isCompleted },
                        { title: '5. Balance Paid', done: r.isBalancePaidVerified || r.isLegacyPaidVerified || isCompleted },
                        { title: '6. Settled', done: isCompleted },
                      ].map((step, idx) => (
                        <div key={idx} style={{ textAlign: 'center' }}>
                          <div
                            style={{
                              width: 24,
                              height: 24,
                              borderRadius: '50%',
                              background: step.done ? '#166534' : '#e2e8f0',
                              color: step.done ? '#ffffff' : '#64748b',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: '0.72rem',
                              fontWeight: 800,
                              margin: '0 auto 4px',
                            }}
                          >
                            {step.done ? '✓' : idx + 1}
                          </div>
                          <span style={{ fontSize: '0.72rem', fontWeight: step.done ? 700 : 500, color: step.done ? '#166534' : '#64748b' }}>
                            {step.title}
                          </span>
                        </div>
                      ))}
                    </div>

                    {/* Financial Summary */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
                        gap: 12,
                        marginBottom: 16,
                      }}
                    >
                      <div className="card" style={{ padding: 14, background: '#ffffff' }}>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                          Winning Bid Rate
                        </span>
                        <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#166534', marginTop: 2 }}>
                          ₹{ratePerKg.toLocaleString('en-IN')}/{unit}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2 }}>
                          Lot: {initialQty} {unit}
                        </div>
                      </div>

                      <div className="card" style={{ padding: 14, background: '#ffffff' }}>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                          Scale Weight
                        </span>
                        <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', marginTop: 2 }}>
                          {r.hasVerifiedOrSubmittedWeight ? `${verifiedWeight} ${unit}` : `${initialQty} ${unit} (Est)`}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2 }}>
                          {isWeightConfirmed ? '✓ Confirmed by Buyer' : isWeightSubmitted ? '⏳ Awaiting Buyer Verification' : 'Pending Weighment'}
                        </div>
                      </div>

                      <div className="card" style={{ padding: 14, background: '#ffffff' }}>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                          Scrap Value
                        </span>
                        <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#0f172a', marginTop: 2 }}>
                          {fmtINR(materialTotal)}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2 }}>
                          {verifiedWeight} {unit} × ₹{ratePerKg}/{unit}
                        </div>
                      </div>

                      <div className="card" style={{ padding: 14, background: '#fffbeb', border: '1px solid #fde68a' }}>
                        <span style={{ fontSize: '0.72rem', color: '#b45309', textTransform: 'uppercase', fontWeight: 700 }}>
                          Seller Fee (-{sellerCommissionRate}%)
                        </span>
                        <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#b45309', marginTop: 2 }}>
                          -₹{sellerCommission.toLocaleString('en-IN')}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: '#166534', fontWeight: 800, marginTop: 2 }}>
                          Net Payout: {fmtINR(sellerPayout)}
                        </div>
                      </div>

                      {r.settlementMode === 'single' ? (
                        <div className="card" style={{ padding: 14, background: isCompleted ? '#f0fdf4' : '#fffbeb', border: isCompleted ? '1px solid #bbf7d0' : '1px solid #fde68a' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontSize: '0.72rem', color: isCompleted ? '#166534' : '#b45309', textTransform: 'uppercase', fontWeight: 700 }}>
                              Seller Net Payout
                            </span>
                            <span style={{ fontSize: '0.68rem', fontWeight: 800, padding: '1px 6px', borderRadius: 4, background: isCompleted ? '#dcfce7' : '#fef3c7', color: isCompleted ? '#166534' : '#b45309' }}>
                              {isCompleted ? '✓ RECEIVED' : 'PENDING'}
                            </span>
                          </div>
                          <div style={{ fontSize: '1.2rem', fontWeight: 900, color: isCompleted ? '#166534' : '#b45309', marginTop: 2 }}>
                            {fmtINR(sellerPayout)}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2 }}>
                            Remaining Receivable: {fmtINR(sellerRemainingReceivable)}
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="card" style={{ padding: 14, background: advancePaid ? '#f0fdf4' : '#eff6ff', border: advancePaid ? '1px solid #bbf7d0' : '1px solid #bfdbfe' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <span style={{ fontSize: '0.72rem', color: advancePaid ? '#166534' : '#1e40af', textTransform: 'uppercase', fontWeight: 700 }}>
                                {advancePct}% Advance Share
                              </span>
                              <span style={{ fontSize: '0.68rem', fontWeight: 800, padding: '1px 6px', borderRadius: 4, background: advancePaid ? '#dcfce7' : isConfirmingAdvance ? '#fef3c7' : '#dbeafe', color: advancePaid ? '#166534' : isConfirmingAdvance ? '#b45309' : '#1e40af' }}>
                                {advancePaid ? '✓ RECEIVED' : isConfirmingAdvance ? '⏳ CONFIRM' : 'PENDING'}
                              </span>
                            </div>
                            <div style={{ fontSize: '1.2rem', fontWeight: 900, color: advancePaid ? '#166534' : '#1e40af', marginTop: 2 }}>
                              {fmtINR(sellerAdvanceAmount)}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2 }}>
                              {advancePaid ? 'Pickup Authorized' : `Buyer Advance: ${fmtINR(buyerAdvanceAmount)}`}
                            </div>
                          </div>

                          <div className="card" style={{ padding: 14, background: isCompleted || r.isBalancePaidVerified ? '#f0fdf4' : '#fffbeb', border: isCompleted || r.isBalancePaidVerified ? '1px solid #bbf7d0' : '1px solid #fde68a' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <span style={{ fontSize: '0.72rem', color: isCompleted || r.isBalancePaidVerified ? '#166534' : '#b45309', textTransform: 'uppercase', fontWeight: 700 }}>
                                Balance Share ({100 - advancePct}%)
                              </span>
                              <span style={{ fontSize: '0.68rem', fontWeight: 800, padding: '1px 6px', borderRadius: 4, background: isCompleted || r.isBalancePaidVerified ? '#dcfce7' : '#fef3c7', color: isCompleted || r.isBalancePaidVerified ? '#166534' : '#b45309' }}>
                                {isCompleted || r.isBalancePaidVerified ? '✓ SETTLED' : isConfirmingBalance ? '⏳ CONFIRM' : advancePaid ? 'DUE AT SCALE' : 'AWAITING ADVANCE'}
                              </span>
                            </div>
                            <div style={{ fontSize: '1.2rem', fontWeight: 900, color: isCompleted || r.isBalancePaidVerified ? '#166534' : '#b45309', marginTop: 2 }}>
                              {fmtINR(sellerBalanceAmount)}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2 }}>
                              Receivable: {fmtINR(sellerRemainingReceivable)}
                            </div>
                          </div>
                        </>
                      )}
                    </div>

                    {/* ACTION CARD 1: ORDER ACCEPTANCE */}
                    {r.unifiedStatus === 'ORDER_PLACED' && (
                      <div
                        style={{
                          background: '#ffffff',
                          border: '2px solid #166534',
                          borderRadius: 12,
                          padding: 16,
                          marginBottom: 16,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 12,
                        }}
                      >
                        <div>
                          <strong style={{ fontSize: '1rem', color: '#166534' }}>
                            Step 1: Accept Scrap Purchase Order
                          </strong>
                          <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#475569' }}>
                            Buyer {tx.buyer?.businessName || tx.buyer?.name} won this scrap lot. Accept the order to notify the buyer to pay the {advancePct}% advance deposit.
                          </p>
                        </div>
                        <button
                          className="btn btn-primary"
                          style={{ background: '#166534', borderColor: '#166534', fontWeight: 800 }}
                          onClick={() => handleAcceptOrder(tx)}
                          disabled={acting === tx._id}
                        >
                          {acting === tx._id ? <Loader2 size={16} className="sb-spin" /> : <Check size={16} />}
                          Accept Purchase Order
                        </button>
                      </div>
                    )}

                    {/* ACTION CARD 2: ADVANCE DEPOSIT & RECORD SCRAP COLLECTION */}
                    {['ACCEPTED', 'ADVANCE_VERIFICATION_PENDING', 'PICKUP_SCHEDULED'].includes(r.unifiedStatus) && (
                      <div
                        style={{
                          background: advancePaid ? '#f0fdf4' : '#eff6ff',
                          border: advancePaid ? '1.5px solid #86efac' : '1.5px solid #93c5fd',
                          borderRadius: 12,
                          padding: 16,
                          marginBottom: 16,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 12,
                        }}
                      >
                        <div>
                          <strong style={{ fontSize: '0.95rem', color: advancePaid ? '#14532d' : '#1e40af' }}>
                            {advancePaid ? `Step 2: ${advancePct}% Advance Received (${fmtINR(sellerAdvanceAmount)} Seller Share) · Scrap Pickup Authorized` : `Step 2: Awaiting ${advancePct}% Advance Deposit from Buyer`}
                          </strong>
                          <p style={{ margin: '4px 0 0', fontSize: '0.825rem', color: advancePaid ? '#166534' : '#1e3a8a' }}>
                            {advancePaid
                              ? `Buyer paid ${advancePct}% advance (${fmtINR(buyerAdvanceAmount)}). Once the buyer collects scrap at your yard, mark collection complete to enter scale weighment.`
                              : `Buyer must pay ${advancePct}% advance deposit of ${fmtINR(buyerAdvanceAmount)} before scrap pickup. Once paid or confirmed, scrap collection will be unlocked.`}
                          </p>
                        </div>
                        {advancePaid ? (
                          <button
                            className="btn btn-primary"
                            style={{ background: '#166534', borderColor: '#166534', fontWeight: 700 }}
                            onClick={() => handleCollect(tx)}
                            disabled={acting === tx._id}
                          >
                            {acting === tx._id ? <Loader2 size={16} className="sb-spin" /> : <Check size={16} />}
                            Mark Scrap Collected at Yard
                          </button>
                        ) : (
                          <span
                            style={{
                              background: '#dbeafe',
                              color: '#1e40af',
                              padding: '6px 12px',
                              borderRadius: 8,
                              fontSize: '0.8rem',
                              fontWeight: 700,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                            }}
                          >
                            <Clock size={14} /> Waiting for Buyer Deposit
                          </span>
                        )}
                      </div>
                    )}

                    {/* ACTION CARD 3: WEIGHMENT RECORDING */}
                    {(!isWeightSubmitted && !isWeightConfirmed && !isCompleted && (r.unifiedStatus === 'COLLECTED' || isWeightDisputed)) && (
                      <div className="card" style={{ padding: 20, marginBottom: 16, background: '#ffffff', border: '1.5px solid #cbd5e1' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                          <Scale size={18} color="#166534" />
                          <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800 }}>
                            {isWeightDisputed ? 'Revise Disputed Weight' : 'Step 3: Record Actual Net Scale Weight'}
                          </h4>
                        </div>

                        <p style={{ margin: '0 0 14px 0', fontSize: '0.85rem', color: '#475569' }}>
                          Weigh the scrap material lot during physical pickup. Enter net measured weight below and upload a weighing slip or photo as proof. The buyer will verify weight and settle the remaining balance after deducting the 50% advance deposit.
                        </p>

                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12, alignItems: 'flex-end' }}>
                          <div>
                            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>
                              Actual Net Weight ({unit}) <span style={{ color: '#ef4444' }}>*</span>
                            </label>
                            <input
                              type="number"
                              min="0.1"
                              step="any"
                              placeholder={`e.g. ${initialQty}`}
                              value={weighmentInput[tx._id] || ''}
                              onChange={(e) => {
                                const val = e.target.value
                                setWeighmentInput({ ...weighmentInput, [tx._id]: val })
                                const num = Number(val)
                                if (weighmentErrors[tx._id]) {
                                  setWeighmentErrors(prev => ({
                                    ...prev,
                                    [tx._id]: (!val || isNaN(num) || num <= 0) ? 'Please enter a valid positive measured scale weight' : '',
                                  }))
                                }
                              }}
                              aria-invalid={Boolean(weighmentErrors[tx._id])}
                              style={{ width: '100%', padding: '8px 12px', borderRadius: 8, border: `1px solid ${weighmentErrors[tx._id] ? '#ef4444' : '#cbd5e1'}`, fontSize: '0.9rem' }}
                            />
                            {weighmentErrors[tx._id] && <div className="form-error">{weighmentErrors[tx._id]}</div>}
                          </div>

                          <div>
                            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>
                              Weighbridge Slip Photo / Receipt
                            </label>
                            <input
                              type="file"
                              accept="image/*,application/pdf"
                              onChange={(e) => setWeighmentFiles({ ...weighmentFiles, [tx._id]: e.target.files?.[0] })}
                              style={{ fontSize: '0.8rem' }}
                            />
                          </div>

                          <div>
                            <button
                              className="btn btn-primary"
                              style={{ width: '100%', background: '#166534', borderColor: '#166534', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}
                              onClick={() => handleSubmitWeight(tx)}
                              disabled={acting === tx._id}
                            >
                              {acting === tx._id ? <Loader2 size={16} className="sb-spin" /> : <Upload size={16} />}
                              Submit Weight for Approval
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* ACTION CARD 4: CONFIRM PAYMENT RECEIVED */}
                    {isPaymentProcessing && (
                      <div
                        style={{
                          background: '#fffbeb',
                          border: '2px solid #f59e0b',
                          borderRadius: 14,
                          padding: 20,
                          marginBottom: 16,
                          boxShadow: '0 4px 12px rgba(217, 119, 6, 0.1)',
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 14 }}>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#b45309' }}>
                              <Clock size={20} />
                              <strong style={{ fontSize: '1.05rem' }}>
                                Buyer Submitted {isConfirmingAdvance ? `${advancePct}% Advance Payment of ${fmtINR(buyerAdvanceAmount)} (Seller share: ${fmtINR(sellerAdvanceAmount)})` : `Remaining Balance of ${fmtINR(buyerBalanceAmount)} (Seller net share: ${fmtINR(sellerBalanceAmount)})`}
                              </strong>
                            </div>
                            <p style={{ margin: '6px 0 0', fontSize: '0.85rem', color: '#92400e' }}>
                              Stage: <strong>{isConfirmingAdvance ? `Stage 1: ${advancePct}% Advance Deposit` : 'Stage 2: Final Balance Settlement'}</strong> · Method: <strong>{(isConfirmingAdvance ? tx.advancePaymentMethod : tx.balancePaymentMethod || tx.paymentMethod || 'BANK TRANSFER / CASH').toUpperCase()}</strong>
                              {(isConfirmingAdvance ? tx.advanceDetails?.transactionReference : tx.balanceDetails?.transactionReference) ? ` · Ref: ${isConfirmingAdvance ? tx.advanceDetails?.transactionReference : tx.balanceDetails?.transactionReference}` : ''}
                            </p>
                            {tx.paymentDetails?.notes && (
                              <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: '#78350f' }}>
                                Buyer Notes: "{tx.paymentDetails.notes}"
                              </p>
                            )}
                          </div>

                          <div style={{ display: 'flex', gap: 8 }}>
                            {tx.paymentDetails?.evidence && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => setEvidenceModal({
                                  isOpen: true,
                                  title: `Buyer Payment Proof — ${tx.material?.name}`,
                                  url: tx.paymentDetails.evidence,
                                  notes: `UTR: ${tx.paymentDetails?.utrNumber || 'N/A'}`,
                                })}
                              >
                                View Payment Proof
                              </button>
                            )}

                            <button
                              className="btn btn-primary"
                              style={{
                                background: '#166534',
                                borderColor: '#166534',
                                fontWeight: 800,
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                              }}
                              onClick={() => handleConfirmPaymentReceived(tx)}
                              disabled={acting === tx._id}
                            >
                              {acting === tx._id ? <Loader2 size={16} className="sb-spin" /> : <CheckCircle2 size={16} />}
                              Confirm {fmtINR(isConfirmingAdvance ? buyerAdvanceAmount : buyerBalanceAmount)} Received
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* COMPLETED CARD */}
                    {isCompleted && (
                      <>
                        <div
                          style={{
                            background: '#dcfce7',
                            border: '1.5px solid #86efac',
                            borderRadius: 12,
                            padding: 16,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: 12,
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                            <CheckCircle2 size={20} color="#166534" />
                            <div>
                              <strong style={{ color: '#14532d', fontSize: '0.95rem' }}>
                                Order Completed &amp; Seller Payout Reconciled
                              </strong>
                              <div style={{ fontSize: '0.8rem', color: '#166534', marginTop: 2 }}>
                                Net Payout: ₹{sellerPayout.toLocaleString('en-IN')} (Scrap ₹{materialTotal.toLocaleString('en-IN')} − {sellerCommissionRate}% Fee ₹{sellerCommission.toLocaleString('en-IN')}) via {tx.paymentMethod?.toUpperCase() || 'Settlement'}.
                              </div>
                            </div>
                          </div>

                          <button
                            className="btn btn-primary"
                            style={{
                              background: '#166534',
                              borderColor: '#166534',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6,
                              fontWeight: 700,
                            }}
                            onClick={() => setReceiptModalTx(tx)}
                          >
                            <FileText size={15} /> Download / Print Official Receipt
                          </button>
                        </div>

                        {tx.sellerRating?.rating && (
                          <div style={{ marginTop: 12, padding: '10px 14px', borderRadius: 10, background: '#fefce8', border: '1px solid #fde047', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                            <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#713f12' }}>
                              Buyer Rated This Order: {tx.sellerRating.rating}/5 Stars {tx.sellerRating.review ? `— "${tx.sellerRating.review}"` : ''}
                            </span>
                            <SellerRatingBadge average={tx.sellerRating.rating} count={1} compact />
                          </div>
                        )}
                      </>
                    )}

                    {/* Scrap Quality Inspection & Dispute Panel */}
                    <div style={{ marginTop: 16 }}>
                      <QualityVerificationPanel
                        tx={tx}
                        role="seller"
                        onUpdated={(updatedTx) => {
                          if (updatedTx?._id) {
                            setTxns(prev => prev.map(item => (item._id === updatedTx._id ? updatedTx : item)))
                          } else {
                            loadTxns()
                          }
                        }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* ── Official Receipt Modal ── */}
      {receiptModalTx && (
        <TransactionReceiptModal
          isOpen={Boolean(receiptModalTx)}
          tx={receiptModalTx}
          onClose={() => setReceiptModalTx(null)}
        />
      )}

      {/* ── Evidence Preview Modal ── */}
      <EvidenceModal
        isOpen={evidenceModal.isOpen}
        onClose={() => setEvidenceModal({ isOpen: false, title: '', url: '', notes: '' })}
        title={evidenceModal.title}
        imageUrl={evidenceModal.url}
        notes={evidenceModal.notes}
      />
    </div>
  )
}
