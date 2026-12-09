import React, { useEffect, useState, useCallback, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  CreditCard,
  CheckCircle2,
  Clock,
  XCircle,
  IndianRupee,
  Loader2,
  ShieldCheck,
  Scale,
  Truck,
  AlertCircle,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Sparkles,
  ArrowRight,
  FileCheck,
  Upload,
  History,
  FileText,
  Smartphone,
  Building,
  Banknote,
  QrCode,
  Copy,
  Info
} from 'lucide-react'
import { transactionsAPI, paymentAPI } from '../../services/api'
import { useAuth } from '../../context/AuthContext'
import { format } from 'date-fns'
import toast from 'react-hot-toast'
import EvidenceModal from '../common/EvidenceModal'
import { getImageUrl } from '../../utils/imageUrl'
import { getReconciled } from '../../utils/reconciledTransaction'
import BuyerPaymentModal from './BuyerPaymentModal'
import TransactionReceiptModal from '../common/TransactionReceiptModal'
import QualityVerificationPanel from '../common/QualityVerificationPanel'
import BuyerRateSellerCard from '../common/SellerRatingSection'
import AnimatedText from '../ui/animated-text'
import './BuyerComponents.css'
import './BuyerTransactions.css'

/* ── Order Status Configuration (matches unified backend states) ── */
const ORDER_STATUS_CONFIG = {
  ORDER_PLACED: {
    icon: <Clock size={18} />,
    color: 'bt-icon-amber',
    badge: 'badge-amber',
    label: 'Advance Pending',
    desc: 'Auction won. Pay advance deposit to authorize scrap pickup.',
    step: 1,
  },
  ACCEPTED: {
    icon: <CheckCircle2 size={18} />,
    color: 'bt-icon-blue',
    badge: 'badge-blue',
    label: 'Order Accepted · Advance Due',
    desc: 'Seller accepted order. Pay advance deposit to schedule scrap pickup.',
    step: 1,
  },
  ADVANCE_VERIFICATION_PENDING: {
    icon: <Clock size={18} />,
    color: 'bt-icon-amber',
    badge: 'badge-amber',
    label: 'Advance Verifying',
    desc: 'Advance payment submitted. Awaiting seller confirmation of receipt.',
    step: 2,
  },
  PICKUP_SCHEDULED: {
    icon: <Truck size={18} />,
    color: 'bt-icon-blue',
    badge: 'badge-blue',
    label: 'Advance Paid · Pickup Scheduled',
    desc: 'Advance received and verified. Collection scheduled at seller scrap yard.',
    step: 2,
  },
  COLLECTED: {
    icon: <Scale size={18} />,
    color: 'bt-icon-purple',
    badge: 'badge-purple',
    label: 'Scrap Collected',
    desc: 'Material collected. Weighbridge scale measurement in progress.',
    step: 3,
  },
  WEIGHT_VERIFIED: {
    icon: <Scale size={18} />,
    color: 'bt-icon-amber',
    badge: 'badge-amber',
    label: 'Weight Measured',
    desc: 'Seller recorded net weight. Verification required by buyer.',
    step: 4,
  },
  DISPUTED: {
    icon: <AlertTriangle size={18} />,
    color: 'bt-icon-red',
    badge: 'badge-red',
    label: 'Weight Disputed',
    desc: 'Weight dispute under administrative review.',
    step: 4,
  },
  PAYMENT_PENDING: {
    icon: <CreditCard size={18} />,
    color: 'bt-icon-amber',
    badge: 'badge-amber',
    label: 'Remaining Balance Due',
    desc: 'Actual weight confirmed. Settle remaining balance to complete order.',
    step: 5,
  },
  BALANCE_VERIFICATION_PENDING: {
    icon: <Clock size={18} />,
    color: 'bt-icon-amber',
    badge: 'badge-amber',
    label: 'Balance Verifying',
    desc: 'Balance payment submitted. Awaiting seller confirmation of receipt.',
    step: 5,
  },
  PAYMENT_FAILED: {
    icon: <XCircle size={18} />,
    color: 'bt-icon-red',
    badge: 'badge-red',
    label: 'Payment Disputed / Failed',
    desc: 'Payment issue reported. Please check and retry.',
    step: 5,
  },
  COMPLETED: {
    icon: <CheckCircle2 size={18} />,
    color: 'bt-icon-green',
    badge: 'badge-green',
    label: 'Completed & Settled',
    desc: 'Full payment settled and verified by both parties. Official receipt generated.',
    step: 6,
  },
  CANCELLED: {
    icon: <XCircle size={18} />,
    color: 'bt-icon-red',
    badge: 'badge-gray',
    label: 'Cancelled',
    desc: 'This order was cancelled.',
    step: 0,
  },
}

/* ── Helper: format rupee amount ── */
function fmtINR(val) {
  if (val === undefined || val === null || isNaN(val)) return '—'
  return `₹${Math.round(val).toLocaleString('en-IN')}`
}

export default function BuyerTransactions({ setTitle }) {
  useEffect(() => setTitle('Transactions'), [setTitle])
  const { user } = useAuth()
  const [txns, setTxns] = useState([])
  const [loading, setLoading] = useState(true)
  const [acting, setActing] = useState(null)
  const [expanded, setExpanded] = useState(null)
  const [activeTab, setActiveTab] = useState('all') // 'all' | 'pay_now' | 'verify_weight' | 'in_progress' | 'completed'

  // Modals state
  const [paymentModalTx, setPaymentModalTx] = useState(null)
  const [receiptModalTx, setReceiptModalTx] = useState(null)
  const [evidenceModal, setEvidenceModal] = useState({ isOpen: false, title: '', url: '', notes: '' })
  const [disputeModal, setDisputeModal] = useState({ isOpen: false, tx: null, reason: '', file: null })

  const loadTxns = useCallback(() => {
    setLoading(true)
    transactionsAPI.getMine()
      .then(r => {
        const list = r.data.transactions || []
        setTxns(list)
        // Auto-expand actionable card (payment pending or weight verification pending)
        const actionable = list.find(t =>
          t.orderStatus === 'PAYMENT_PENDING' ||
          t.weightVerificationStatus === 'weight_submitted' ||
          t.paymentStatus === 'PENDING'
        )
        if (actionable) setExpanded(prev => prev || actionable._id)
      })
      .catch(() => setTxns([]))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    loadTxns()
  }, [loadTxns])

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

  const isOwner = useCallback((tx) => {
    if (!user || !tx) return false
    const buyerId = tx.buyer?._id ? String(tx.buyer._id) : String(tx.buyer || '')
    return buyerId === String(user._id)
  }, [user])

  /* ── Confirm verified weight ── */
  const handleConfirmWeight = async (tx) => {
    const r = getReconciled(tx)
    const confirmedW = r?.effectiveWeight || tx.verifiedWeight || tx.finalWeighment || 0
    const buyerPayableAmt = r?.totalBuyerPayable || tx.totalBuyerPayable || 0

    if (!window.confirm(`Confirm net measured scale weight of ${confirmedW} ${tx.unit || 'kg'}? Once confirmed, total buyer payable of ₹${buyerPayableAmt.toLocaleString('en-IN')} (incl. ${r?.buyerCommissionRate ?? 1}% platform fee) will be locked for remaining balance settlement.`)) {
      return
    }

    setActing(tx._id)
    try {
      await transactionsAPI.confirmWeight(tx._id)
      toast.success('Net measured weight confirmed! Order is now ready for payment.')
      loadTxns()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to confirm weight')
    } finally {
      setActing(null)
    }
  }

  /* ── Submit weight dispute ── */
  const handleDisputeSubmit = async (e) => {
    e?.preventDefault()
    if (!disputeModal.tx || !disputeModal.reason.trim()) {
      toast.error('Please provide a specific reason for disputing the weight.')
      return
    }

    setActing(disputeModal.tx._id)
    try {
      const formData = new FormData()
      formData.append('reason', disputeModal.reason.trim())
      if (disputeModal.file) {
        formData.append('evidence', disputeModal.file)
      }

      await transactionsAPI.disputeWeight(disputeModal.tx._id, formData)
      toast.success('Weight dispute submitted. Seller notified. Settlement paused.')
      setDisputeModal({ isOpen: false, tx: null, reason: '', file: null })
      loadTxns()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit dispute')
    } finally {
      setActing(null)
    }
  }

  /* ── Mark Scrap Collected ── */
  const handleCollect = async (tx) => {
    setActing(tx._id)
    try {
      await transactionsAPI.collect(tx._id)
      toast.success('Scrap collection recorded. Weighment verification is now open.')
      loadTxns()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to record collection')
    } finally {
      setActing(null)
    }
  }

  // Filter transactions by tab (strictly using backend reconciled state)
  const isActionableToPay = (t) => {
    const r = getReconciled(t)
    if (!r || r.isCompleted || r.unifiedStatus === 'CANCELLED' || r.isWeightDisputed || r.isQualityDisputeOpen || r.isRefundPending) return false
    if (r.isAdvanceSubmittedAwaitingSeller || r.isBalanceSubmittedAwaitingSeller) return false
    if (!r.isAdvancePaidVerified && ['ORDER_PLACED', 'ACCEPTED', 'PAYMENT_FAILED'].includes(r.unifiedStatus)) return true
    if (r.isAdvancePaidVerified && r.isWeightConfirmed && !r.isBalancePaidVerified && r.buyerOutstandingBalance > 0) return true
    return false
  }

  const filteredTxns = useMemo(() => {
    if (activeTab === 'pay_now') {
      return txns.filter(isActionableToPay)
    }
    if (activeTab === 'verify_weight') {
      return txns.filter(t => {
        const r = getReconciled(t)
        return r?.isWeightSubmitted || r?.isWeightDisputed
      })
    }
    if (activeTab === 'in_progress') {
      return txns.filter(t => {
        const r = getReconciled(t)
        return r && !r.isCompleted && r.unifiedStatus !== 'CANCELLED'
      })
    }
    if (activeTab === 'completed') {
      return txns.filter(t => getReconciled(t)?.isCompleted)
    }
    return txns
  }, [txns, activeTab])

  // Tab counts
  const payNowCount = useMemo(() => txns.filter(isActionableToPay).length, [txns])
  const verifyWeightCount = useMemo(() =>
    txns.filter(t => {
      const r = getReconciled(t)
      return r?.isWeightSubmitted || r?.isWeightDisputed
    }).length,
    [txns]
  )
  const inProgressCount = useMemo(() =>
    txns.filter(t => {
      const r = getReconciled(t)
      return r && !r.isCompleted && r.unifiedStatus !== 'CANCELLED'
    }).length,
    [txns]
  )
  const completedCount = useMemo(() =>
    txns.filter(t => getReconciled(t)?.isCompleted).length,
    [txns]
  )

  if (loading) return <div className="skeleton" style={{ height: 360, borderRadius: 'var(--radius-xl)' }} />

  return (
    <div className="bt-container">
      {/* ── Page Header ── */}
      <div className="bt-header">
        <div className="bt-title-area">
          <AnimatedText
            text="Buyer Orders & Settlement Center"
            className="text-2xl lg:text-3xl font-extrabold text-slate-900 tracking-tight"
            animationType="words"
            staggerDelay={0.06}
            duration={0.6}
          />
          <p className="bt-subtitle">
            Pay sellers directly after scrap collection and actual weight verification via UPI, Bank Transfer or Cash.
          </p>
        </div>

        {/* Filter Tabs */}
        <div className="bt-tabs">
          <button
            className={`bt-tab-btn ${activeTab === 'all' ? 'active' : ''}`}
            onClick={() => setActiveTab('all')}
          >
            All <span className="bt-tab-count">{txns.length}</span>
          </button>
          <button
            className={`bt-tab-btn ${activeTab === 'pay_now' ? 'active' : ''}`}
            onClick={() => setActiveTab('pay_now')}
            style={payNowCount > 0 ? { color: '#166534', fontWeight: 800 } : {}}
          >
            Ready to Pay <span className="bt-tab-count" style={payNowCount > 0 ? { background: '#166534', color: '#fff' } : {}}>{payNowCount}</span>
          </button>
          <button
            className={`bt-tab-btn ${activeTab === 'verify_weight' ? 'active' : ''}`}
            onClick={() => setActiveTab('verify_weight')}
            style={verifyWeightCount > 0 ? { color: '#2563eb', fontWeight: 700 } : {}}
          >
            Verify Weight <span className="bt-tab-count" style={verifyWeightCount > 0 ? { background: '#2563eb', color: '#fff' } : {}}>{verifyWeightCount}</span>
          </button>
          <button
            className={`bt-tab-btn ${activeTab === 'in_progress' ? 'active' : ''}`}
            onClick={() => setActiveTab('in_progress')}
          >
            In Progress <span className="bt-tab-count">{inProgressCount}</span>
          </button>
          <button
            className={`bt-tab-btn ${activeTab === 'completed' ? 'active' : ''}`}
            onClick={() => setActiveTab('completed')}
          >
            Completed <span className="bt-tab-count">{completedCount}</span>
          </button>
        </div>
      </div>

      {/* ── Action Required Callout Banner ── */}
      {payNowCount > 0 && activeTab !== 'completed' && (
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
              <CreditCard size={20} />
            </div>
            <div>
              <div style={{ fontWeight: 800, fontSize: '0.95rem', color: '#14532d' }}>
                Payment Ready: {payNowCount} scrap order{payNowCount > 1 ? 's' : ''} with verified weighment
              </div>
              <div style={{ fontSize: '0.825rem', color: '#166534' }}>
                Actual scale weight verified. Choose your payment method (UPI, Bank Transfer, or Cash) to complete order.
              </div>
            </div>
          </div>
          <button
            className="btn btn-primary"
            style={{
              background: '#166534',
              borderColor: '#166534',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
            }}
            onClick={() => {
              setActiveTab('pay_now')
              const first = txns.find(t =>
                (t.orderStatus === 'PAYMENT_PENDING' || t.weightVerificationStatus === 'weight_confirmed') &&
                !['PAID', 'CASH_RECEIVED', 'completed'].includes(t.paymentStatus)
              )
              if (first) setExpanded(first._id)
            }}
          >
            <CreditCard size={15} />
            View Orders to Pay
          </button>
        </div>
      )}

      {/* ── Empty State ── */}
      {filteredTxns.length === 0 ? (
        <div className="empty-state card" style={{ padding: 48, textAlign: 'center' }}>
          <div className="empty-state-icon" style={{ margin: '0 auto 16px' }}><CreditCard size={36} /></div>
          <h3 style={{ marginBottom: 6 }}>No orders in this view</h3>
          <p style={{ color: 'var(--text-muted)', marginBottom: 20 }}>
            {activeTab === 'pay_now'
              ? 'You have no pending payments. Great job!'
              : 'Once you win lots in auctions, your purchase orders and weighment cards will appear here.'}
          </p>
          <Link to="/buyer/won" className="btn btn-primary" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: '#166534', borderColor: '#166534' }}>
            Check Won Auctions <ArrowRight size={15} />
          </Link>
        </div>
      ) : (
        /* ── Orders List ── */
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {filteredTxns.map(tx => {
            const r = getReconciled(tx)
            const orderCfg = ORDER_STATUS_CONFIG[r.unifiedStatus] || ORDER_STATUS_CONFIG.ORDER_PLACED
            const open = expanded === tx._id
            const isCompleted = r.isCompleted
            const isWeightSubmitted = r.isWeightSubmitted
            const isWeightConfirmed = r.isWeightConfirmed
            const isProcessing = r.isAdvanceSubmittedAwaitingSeller || r.isBalanceSubmittedAwaitingSeller
            const unit = tx.unit || 'kg'
            const ratePerKg = r.ratePerKg
            const initialQty = r.initialQuantity
            const verifiedWeight = r.effectiveWeight
            const materialTotal = r.scrapValue
            const buyerCommissionRate = r.buyerCommissionRate
            const buyerCommission = r.buyerCommission
            const totalBuyerPayable = r.totalBuyerPayable
            const advancePct = r.advancePercentage
            const advanceAmount = r.buyerAdvanceAmount
            const advancePaid = r.isAdvancePaidVerified
            const finalAmount = totalBuyerPayable
            const remainingBalance = r.buyerBalanceAmount
            const outstandingBalance = r.buyerOutstandingBalance

            const isAdvancePending = !advancePaid && !isProcessing && !isCompleted && ['ORDER_PLACED', 'ACCEPTED', 'PAYMENT_FAILED'].includes(r.unifiedStatus)
            const isBalancePending = advancePaid && isWeightConfirmed && !r.isBalancePaidVerified && !isProcessing && !isCompleted && !r.isQualityDisputeOpen && !r.isRefundPending && outstandingBalance > 0
            const isReadyToPay = isAdvancePending || isBalancePending
            const orderId = tx.orderId || `ORD-${new Date().getFullYear()}-${String(tx._id).slice(-5).toUpperCase()}`

            return (
              <div
                key={tx._id}
                className="card"
                style={{
                  padding: 0,
                  overflow: 'hidden',
                  border: isAdvancePending
                    ? '1.5px solid #2563eb'
                    : isBalancePending
                    ? '1.5px solid #166534'
                    : isWeightSubmitted
                    ? '1.5px solid #2563eb'
                    : isCompleted
                    ? '1.5px solid #86efac'
                    : '1px solid var(--border-light)',
                  boxShadow: isReadyToPay ? '0 4px 14px rgba(22, 101, 52, 0.08)' : '0 2px 8px rgba(0,0,0,0.04)',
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
                    background: isAdvancePending ? '#eff6ff' : isBalancePending ? '#f0fdf4' : 'var(--bg-card)',
                  }}
                  onClick={() => setExpanded(open ? null : tx._id)}
                  title="Click to toggle details"
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: 0, flex: 1 }}>
                    {tx.material?.images?.[0] && getImageUrl(tx.material.images[0]) ? (
                      <img
                        src={getImageUrl(tx.material.images[0])}
                        alt={tx.material?.name || 'Lot'}
                        onError={(e) => { e.currentTarget.style.display = 'none' }}
                        style={{
                          width: 48,
                          height: 48,
                          borderRadius: 10,
                          objectFit: 'cover',
                          flexShrink: 0,
                          border: '1px solid var(--border-light)',
                        }}
                      />
                    ) : (
                      <div
                        style={{
                          width: 48,
                          height: 48,
                          borderRadius: 10,
                          background: isCompleted ? '#dcfce7' : isAdvancePending ? '#dbeafe' : isBalancePending ? '#dcfce7' : '#f1f5f9',
                          color: isCompleted ? '#166534' : isAdvancePending ? '#1e40af' : isBalancePending ? '#166534' : '#2563eb',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {orderCfg.icon}
                      </div>
                    )}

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
                            background: isCompleted ? '#dcfce7' : isProcessing ? '#fef3c7' : advancePaid ? '#dbeafe' : '#f1f5f9',
                            color: isCompleted ? '#166534' : isProcessing ? '#b45309' : advancePaid ? '#1e40af' : '#64748b',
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
                        <span>Seller: <strong>{tx.seller?.businessName || tx.seller?.name || 'Verified Scrap Yard'}</strong></span>
                        <span>•</span>
                        <span>Rate: <strong>₹{ratePerKg}/{unit}</strong></span>
                        <span>•</span>
                        <span>{r.hasVerifiedOrSubmittedWeight ? `Verified Weight: ${verifiedWeight} ${unit}` : `Lot Qty: ${initialQty} ${unit}`}</span>
                      </div>
                    </div>
                  </div>

                  {/* Header Right Actions */}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexShrink: 0 }}>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                        {isAdvancePending ? `${advancePct}% Advance Due` : isBalancePending ? 'Remaining Balance Due' : isCompleted ? 'Total Buyer Paid' : 'Total Buyer Payable'}
                      </div>
                      <div style={{ fontSize: '1.25rem', fontWeight: 900, color: isAdvancePending ? '#1e40af' : '#166534' }}>
                        {fmtINR(isAdvancePending ? advanceAmount : isBalancePending ? outstandingBalance : totalBuyerPayable)}
                      </div>
                    </div>

                    {/* Prominent Action Button */}
                    {isAdvancePending ? (
                      <button
                        className="btn btn-primary"
                        style={{
                          background: '#1e40af',
                          borderColor: '#1e40af',
                          fontWeight: 800,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '10px 18px',
                          boxShadow: '0 4px 6px -1px rgba(30, 64, 175, 0.3)',
                        }}
                        onClick={(e) => {
                          e.stopPropagation()
                          setPaymentModalTx(tx)
                        }}
                      >
                        <CreditCard size={16} /> Pay {advancePct}% Advance (₹{advanceAmount.toLocaleString('en-IN')}) →
                      </button>
                    ) : isBalancePending ? (
                      <button
                        className="btn btn-primary"
                        style={{
                          background: '#166534',
                          borderColor: '#166534',
                          fontWeight: 800,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          padding: '10px 18px',
                          boxShadow: '0 4px 6px -1px rgba(22, 101, 52, 0.3)',
                        }}
                        onClick={(e) => {
                          e.stopPropagation()
                          setPaymentModalTx(tx)
                        }}
                      >
                        <CreditCard size={16} /> Pay Balance (₹{outstandingBalance.toLocaleString('en-IN')}) →
                      </button>
                    ) : isWeightSubmitted ? (
                      <button
                        className="btn btn-primary"
                        style={{
                          background: '#2563eb',
                          borderColor: '#2563eb',
                          fontWeight: 700,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                        }}
                        onClick={(e) => {
                          e.stopPropagation()
                          setExpanded(tx._id)
                        }}
                      >
                        <Scale size={15} /> Verify Weight ({tx.finalWeighment} {unit})
                      </button>
                    ) : isProcessing ? (
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          background: '#fef3c7',
                          color: '#b45309',
                          padding: '6px 12px',
                          borderRadius: 8,
                          fontSize: '0.8rem',
                          fontWeight: 700,
                        }}
                      >
                        <Clock size={14} /> Seller Confirmation Pending
                      </span>
                    ) : isCompleted ? (
                      <button
                        className="btn btn-secondary btn-sm"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          fontWeight: 700,
                        }}
                        onClick={(e) => {
                          e.stopPropagation()
                          setReceiptModalTx(tx)
                        }}
                      >
                        <FileText size={15} color="#166534" /> View Receipt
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
                    {/* Stepper Progress */}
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

                    {/* Weight Verification Action Card */}
                    {isWeightSubmitted && !isWeightConfirmed && (
                      <div
                        style={{
                          background: '#eff6ff',
                          border: '1.5px solid #93c5fd',
                          borderRadius: 12,
                          padding: 16,
                          marginBottom: 16,
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#1e40af' }}>
                              <Scale size={18} />
                              <strong style={{ fontSize: '0.95rem' }}>Seller Submitted Actual Measured Weight</strong>
                            </div>
                            <p style={{ margin: '4px 0 0', fontSize: '0.825rem', color: '#1e3a8a' }}>
                              Seller recorded <strong>{tx.finalWeighment} {unit}</strong> at rate of <strong>₹{ratePerKg}/{unit}</strong>.
                              Total payable amount will be <strong>₹{finalAmount.toLocaleString('en-IN')}</strong>.
                            </p>
                          </div>

                          <div style={{ display: 'flex', gap: 8 }}>
                            {tx.weighmentEvidence && (
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() => setEvidenceModal({
                                  isOpen: true,
                                  title: `Weighment Scale Receipt — ${tx.material?.name}`,
                                  url: tx.weighmentEvidence,
                                  notes: `Recorded Weight: ${tx.finalWeighment} ${unit}`,
                                })}
                              >
                                View Scale Receipt
                              </button>
                            )}
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              style={{ color: '#dc2626', borderColor: '#fca5a5' }}
                              onClick={() => setDisputeModal({ isOpen: true, tx, reason: '', file: null })}
                            >
                              Dispute Weight
                            </button>
                            <button
                              type="button"
                              className="btn btn-primary btn-sm"
                              style={{ background: '#166534', borderColor: '#166534' }}
                              onClick={() => handleConfirmWeight(tx)}
                              disabled={acting === tx._id}
                            >
                              {acting === tx._id ? <Loader2 size={14} className="sb-spin" /> : <CheckCircle2 size={14} />}
                              Confirm Weight & Proceed
                            </button>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Financial Metrics Breakdown */}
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
                          Agreed Bid Rate
                        </span>
                        <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#166534', marginTop: 2 }}>
                          ₹{ratePerKg.toLocaleString('en-IN')}
                          <span style={{ fontSize: '0.75rem', fontWeight: 500, color: 'var(--text-muted)' }}>/{unit}</span>
                        </div>
                      </div>

                      <div className="card" style={{ padding: 14, background: '#ffffff' }}>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                          {r.hasVerifiedOrSubmittedWeight ? 'Certified Net Weight' : 'Estimated Lot Qty'}
                        </span>
                        <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', marginTop: 2 }}>
                          {r.hasVerifiedOrSubmittedWeight ? `${verifiedWeight} ${unit}` : `${initialQty} ${unit}`}
                        </div>
                      </div>

                      <div className="card" style={{ padding: 14, background: '#ffffff' }}>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 700 }}>
                          {r.hasVerifiedOrSubmittedWeight ? 'Scrap Value' : 'Est. Scrap Value'}
                        </span>
                        <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#0f172a', marginTop: 2 }}>
                          {fmtINR(materialTotal)}
                        </div>
                      </div>

                      <div className="card" style={{ padding: 14, background: '#f0fdf4', border: '1px solid #bbf7d0' }}>
                        <span style={{ fontSize: '0.72rem', color: '#166534', textTransform: 'uppercase', fontWeight: 700 }}>
                          Buyer Fee ({buyerCommissionRate}%)
                        </span>
                        <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#166534', marginTop: 2 }}>
                          +₹{buyerCommission.toLocaleString('en-IN')}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: '#166534', fontWeight: 700, marginTop: 2 }}>
                          Payable: {fmtINR(totalBuyerPayable)}
                        </div>
                      </div>

                      {r.settlementMode === 'single' ? (
                        <div className="card" style={{ padding: 14, background: isCompleted ? '#f0fdf4' : '#fffbeb', border: isCompleted ? '1px solid #bbf7d0' : '1px solid #fde68a' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span style={{ fontSize: '0.72rem', color: isCompleted ? '#166534' : '#b45309', textTransform: 'uppercase', fontWeight: 700 }}>
                              Full Settlement
                            </span>
                            <span style={{ fontSize: '0.68rem', fontWeight: 800, padding: '1px 6px', borderRadius: 4, background: isCompleted ? '#dcfce7' : '#fef3c7', color: isCompleted ? '#166534' : '#b45309' }}>
                              {isCompleted ? '✓ SETTLED' : 'PENDING'}
                            </span>
                          </div>
                          <div style={{ fontSize: '1.2rem', fontWeight: 900, color: isCompleted ? '#166534' : '#b45309', marginTop: 2 }}>
                            {fmtINR(r.buyerPaidTotal || totalBuyerPayable)}
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2 }}>
                            Due: {fmtINR(outstandingBalance)}
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="card" style={{ padding: 14, background: advancePaid ? '#f0fdf4' : '#eff6ff', border: advancePaid ? '1px solid #bbf7d0' : '1px solid #bfdbfe' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <span style={{ fontSize: '0.72rem', color: advancePaid ? '#166534' : '#1e40af', textTransform: 'uppercase', fontWeight: 700 }}>
                                {advancePct}% Advance
                              </span>
                              <span style={{ fontSize: '0.68rem', fontWeight: 800, padding: '1px 6px', borderRadius: 4, background: advancePaid ? '#dcfce7' : r.isAdvanceSubmittedAwaitingSeller ? '#fef3c7' : '#dbeafe', color: advancePaid ? '#166534' : r.isAdvanceSubmittedAwaitingSeller ? '#b45309' : '#1e40af' }}>
                                {advancePaid ? '✓ PAID' : r.isAdvanceSubmittedAwaitingSeller ? '⏳ VERIFYING' : 'PENDING'}
                              </span>
                            </div>
                            <div style={{ fontSize: '1.2rem', fontWeight: 900, color: advancePaid ? '#166534' : '#1e40af', marginTop: 2 }}>
                              {fmtINR(advanceAmount)}
                            </div>
                          </div>

                          <div className="card" style={{ padding: 14, background: isCompleted || r.isBalancePaidVerified ? '#f0fdf4' : '#fffbeb', border: isCompleted || r.isBalancePaidVerified ? '1px solid #bbf7d0' : '1px solid #fde68a' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                              <span style={{ fontSize: '0.72rem', color: isCompleted || r.isBalancePaidVerified ? '#166534' : '#b45309', textTransform: 'uppercase', fontWeight: 700 }}>
                                Balance ({100 - advancePct}%)
                              </span>
                              <span style={{ fontSize: '0.68rem', fontWeight: 800, padding: '1px 6px', borderRadius: 4, background: isCompleted || r.isBalancePaidVerified ? '#dcfce7' : '#fef3c7', color: isCompleted || r.isBalancePaidVerified ? '#166534' : '#b45309' }}>
                                {isCompleted || r.isBalancePaidVerified ? '✓ SETTLED' : r.isBalanceSubmittedAwaitingSeller ? '⏳ VERIFYING' : advancePaid ? 'DUE AFTER SCALE' : 'AWAITING ADVANCE'}
                              </span>
                            </div>
                            <div style={{ fontSize: '1.2rem', fontWeight: 900, color: isCompleted || r.isBalancePaidVerified ? '#166534' : '#b45309', marginTop: 2 }}>
                              {fmtINR(remainingBalance)}
                            </div>
                            <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 2 }}>
                              Due Now: {fmtINR(outstandingBalance)}
                            </div>
                          </div>
                        </>
                      )}
                    </div>

                    {/* Quality Verification, Image Comparison & Price Adjustment */}
                    <QualityVerificationPanel
                      tx={tx}
                      role="buyer"
                      onUpdated={(updatedTx) => {
                        if (updatedTx?._id) {
                          setTxns(prev => prev.map(item => (item._id === updatedTx._id ? updatedTx : item)))
                        } else {
                          loadTxns()
                        }
                      }}
                    />

                    {/* Dispute Settlement Gate Banner */}
                    {r.isQualityDisputeOpen && !isCompleted && (
                      <div
                        style={{
                          background: '#fef2f2',
                          border: '1.5px solid #fca5a5',
                          borderRadius: 12,
                          padding: 14,
                          marginBottom: 16,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          color: '#991b1b',
                          fontSize: '0.84rem',
                        }}
                      >
                        <AlertTriangle size={18} />
                        <div>
                          <strong>Settlement Paused:</strong> Final balance settlement is locked while the scrap quality verification dispute is open or under review.
                        </div>
                      </div>
                    )}

                    {/* Payment Execution Block */}
                    {isReadyToPay && (
                      <div
                        style={{
                          background: '#ffffff',
                          border: isAdvancePending ? '2px solid #2563eb' : '2px solid #166534',
                          borderRadius: 14,
                          padding: 20,
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 16,
                          boxShadow: isAdvancePending ? '0 4px 12px rgba(37, 99, 235, 0.08)' : '0 4px 12px rgba(22, 101, 52, 0.08)',
                        }}
                      >
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: isAdvancePending ? '#1e40af' : '#166534', fontWeight: 800, fontSize: '1.1rem' }}>
                            <CreditCard size={20} />
                            {isAdvancePending ? (
                              <>Stage 1: {advancePct}% Advance Payment of ₹{advanceAmount.toLocaleString('en-IN')}</>
                            ) : (
                              <>Stage 2: Final Balance Settlement of ₹{outstandingBalance.toLocaleString('en-IN')}</>
                            )}
                          </div>
                          <p style={{ margin: '4px 0 0', fontSize: '0.85rem', color: '#475569' }}>
                            {isAdvancePending ? (
                              <>Pay {advancePct}% advance deposit to authorize scrap pickup and collection. Remaining balance (₹{remainingBalance.toLocaleString('en-IN')}) will be settled after actual weighment.</>
                            ) : (
                              <>Actual weight confirmed ({verifiedWeight} {unit}). {advancePct}% advance (₹{advanceAmount.toLocaleString('en-IN')}) already deducted from ₹{totalBuyerPayable.toLocaleString('en-IN')} payable.</>
                            )}
                          </p>
                        </div>

                        <button
                          className="btn btn-primary"
                          style={{
                            background: isAdvancePending ? '#1e40af' : '#166534',
                            borderColor: isAdvancePending ? '#1e40af' : '#166534',
                            padding: '12px 24px',
                            fontWeight: 800,
                            fontSize: '1rem',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            boxShadow: isAdvancePending ? '0 4px 6px -1px rgba(30, 64, 175, 0.3)' : '0 4px 6px -1px rgba(22, 101, 52, 0.3)',
                          }}
                          onClick={() => setPaymentModalTx(tx)}
                        >
                          <CreditCard size={18} />
                          {isAdvancePending ? `Pay ${advancePct}% Advance (₹${advanceAmount.toLocaleString('en-IN')}) →` : `Pay Remaining Balance (₹${outstandingBalance.toLocaleString('en-IN')}) →`}
                        </button>
                      </div>
                    )}

                    {/* If Under Verification */}
                    {isProcessing && (
                      <div
                        style={{
                          background: '#fef3c7',
                          border: '1.5px solid #fde68a',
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
                          <Clock size={20} color="#b45309" />
                          <div>
                            <strong style={{ color: '#92400e', fontSize: '0.95rem' }}>
                              {r.isAdvanceSubmittedAwaitingSeller
                                ? `${advancePct}% Advance Payment (${fmtINR(advanceAmount)}) is awaiting seller confirmation`
                                : `Remaining Balance (${fmtINR(remainingBalance)}) is awaiting seller confirmation`}
                            </strong>
                            <div style={{ fontSize: '0.8rem', color: '#b45309', marginTop: 2 }}>
                              Method: {(r.isAdvanceSubmittedAwaitingSeller ? tx.advancePaymentMethod : tx.paymentMethod)?.toUpperCase() || 'OFFLINE'}. Seller will confirm receipt shortly.
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* If Completed */}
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
                                Order Completed &amp; Fully Settled
                              </strong>
                              <div style={{ fontSize: '0.8rem', color: '#166534', marginTop: 2 }}>
                                Total Buyer Paid: ₹{totalBuyerPayable.toLocaleString('en-IN')} (₹{materialTotal.toLocaleString('en-IN')} scrap + ₹{buyerCommission.toLocaleString('en-IN')} fee) via {tx.paymentMethod?.toUpperCase() || 'Verified Payment'}.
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

                        <BuyerRateSellerCard
                          tx={tx}
                          isCompleted={isCompleted}
                          onRated={() => loadTxns()}
                        />
                      </>
                    )}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* ── Payment Screen Modal ── */}
      {paymentModalTx && (
        <BuyerPaymentModal
          isOpen={Boolean(paymentModalTx)}
          tx={paymentModalTx}
          onClose={() => setPaymentModalTx(null)}
          onPaymentSuccess={() => {
            loadTxns()
            setPaymentModalTx(null)
          }}
        />
      )}

      {/* ── Official Receipt Modal ── */}
      {receiptModalTx && (
        <TransactionReceiptModal
          isOpen={Boolean(receiptModalTx)}
          tx={receiptModalTx}
          onClose={() => setReceiptModalTx(null)}
        />
      )}

      {/* ── Scale Evidence Preview Modal ── */}
      <EvidenceModal
        isOpen={evidenceModal.isOpen}
        onClose={() => setEvidenceModal({ isOpen: false, title: '', url: '', notes: '' })}
        title={evidenceModal.title}
        imageUrl={evidenceModal.url}
        notes={evidenceModal.notes}
      />

      {/* ── Weight Dispute Modal ── */}
      {disputeModal.isOpen && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(15, 23, 42, 0.75)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: 16,
              maxWidth: 500,
              width: '100%',
              padding: 24,
            }}
          >
            <h3 style={{ margin: '0 0 12px', fontSize: '1.15rem', fontWeight: 800, color: '#dc2626' }}>
              Dispute Measured Weight
            </h3>
            <p style={{ fontSize: '0.85rem', color: '#64748b', margin: '0 0 16px' }}>
              Please describe why the seller's scale weighment is disputed (e.g. scale calibration error, tare weight discrepancy).
            </p>
            <form onSubmit={handleDisputeSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>
                  Dispute Reason <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <textarea
                  required
                  rows={3}
                  value={disputeModal.reason}
                  onChange={(e) => setDisputeModal(m => ({ ...m, reason: e.target.value }))}
                  placeholder="Explain the discrepancy..."
                  style={{ width: '100%', padding: 10, borderRadius: 8, border: '1px solid #cbd5e1' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>
                  Attach Counter-Evidence Photo / Slip (Optional)
                </label>
                <input
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={(e) => setDisputeModal(m => ({ ...m, file: e.target.files?.[0] || null }))}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setDisputeModal({ isOpen: false, tx: null, reason: '', file: null })}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  style={{ background: '#dc2626', borderColor: '#dc2626' }}
                  disabled={acting === disputeModal.tx?._id}
                >
                  {acting === disputeModal.tx?._id ? <Loader2 size={16} className="sb-spin" /> : null}
                  Submit Dispute
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
