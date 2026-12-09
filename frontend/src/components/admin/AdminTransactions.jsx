import React, { useEffect, useState, useCallback, useMemo } from 'react'
import { adminAPI, transactionsAPI, paymentAPI } from '../../services/api'
import {
  CreditCard,
  X,
  Settings,
  Scale,
  AlertTriangle,
  ShieldCheck,
  CheckCircle2,
  Clock,
  FileCheck,
  ExternalLink,
  History,
  Loader2,
  Trash2,
  Info,
  ChevronDown,
  ChevronUp,
  Printer,
  Banknote,
  RotateCcw,
  Gavel,
  Building2,
} from 'lucide-react'
import { format } from 'date-fns'
import toast from 'react-hot-toast'
import EvidenceModal from '../common/EvidenceModal'
import TransactionReceiptModal from '../common/TransactionReceiptModal'
import { getImageUrl } from '../../utils/imageUrl'
import { getReconciled } from '../../utils/reconciledTransaction'

const STATUS_BADGE = {
  advance_pending:              'badge-amber',
  advance_paid:                 'badge-blue',
  pickup_initiated:             'badge-blue',
  balance_pending:              'badge-amber',
  balance_verification_pending: 'badge-purple',
  completed:                    'badge-green',
  payment_failed:               'badge-red',
  refund_pending:               'badge-amber',
  refunded:                     'badge-green',
  disputed:                     'badge-red',
  cancelled:                    'badge-gray',
}

const STATUS_LABEL = {
  advance_pending:              'Advance Due',
  advance_paid:                 'Advance Paid',
  pickup_initiated:             'Pickup',
  balance_pending:              'Balance Due',
  balance_verification_pending: 'Verification Pending',
  completed:                    'Completed',
  payment_failed:               'Payment Failed',
  refund_pending:               'Excess Refund Pending',
  refunded:                     'Excess Refunded',
  disputed:                     'Payment Disputed',
  cancelled:                    'Cancelled',
}

const WEIGHT_BADGE = {
  awaiting_weight:  'badge-amber',
  weight_submitted: 'badge-blue',
  weight_disputed:  'badge-red',
  admin_review:     'badge-purple',
  weight_confirmed: 'badge-green',
}

const WEIGHT_LABEL = {
  awaiting_weight:  'Awaiting Weight',
  weight_submitted: 'Awaiting Buyer Confirmation',
  weight_disputed:  'Weight Disputed',
  admin_review:     'Admin Review',
  weight_confirmed: 'Weight Confirmed',
}

/* ── Helper: format rupee amount to Indian currency string ── */
function fmtCurrency(val) {
  if (val === undefined || val === null || isNaN(val)) return '—'
  return `₹${Math.round(val).toLocaleString('en-IN')}`
}
const fmtPaise = fmtCurrency

export default function AdminTransactions({ setTitle }) {
  useEffect(() => setTitle('Transactions & Weight Verification'), [setTitle])
  const [txns, setTxns] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')
  const [cancelling, setCancelling] = useState(null)
  const [deletingTx, setDeletingTx] = useState(null)
  const [purgingOrphaned, setPurgingOrphaned] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const [advancePct, setAdvancePct] = useState(10)
  const [savingPct, setSavingPct] = useState(false)

  // Resolution modal state
  const [resolutionModal, setResolutionModal] = useState({
    isOpen: false,
    tx: null,
    decision: 'adjust_weight', // 'accept_seller_weight' | 'adjust_weight' | 'request_evidence'
    adjustedWeight: '',
    adminNotes: '',
    submitting: false,
  })

  // Evidence modal state
  const [evidenceModal, setEvidenceModal] = useState({ isOpen: false, title: '', url: '', notes: '' })
  // Audit trail modal state
  const [historyModalTx, setHistoryModalTx] = useState(null)
  // Bidding history & bidder business details modal state
  const [bidHistoryModalTx, setBidHistoryModalTx] = useState(null)
  // Official Receipt Modal
  const [receiptModal, setReceiptModal] = useState({ isOpen: false, tx: null })

  const handleProcessRefund = async (tx) => {
    const amt = tx.refund?.amount || tx.excessAdvanceAmount || 0
    if (!window.confirm(`Process excess advance refund of ₹${amt.toLocaleString('en-IN')} to buyer? This will mark the refund as completed.`)) return

    try {
      await paymentAPI.processRefund(tx._id, { amount: amt })
      toast.success(`Refund of ₹${amt.toLocaleString('en-IN')} processed successfully!`)
      loadTxns()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to process refund')
    }
  }

  const loadTxns = useCallback(() => {
    setLoading(true)
    adminAPI.getTransactions()
      .then(r => setTxns(r.data.transactions || []))
      .catch(() => setTxns([]))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    loadTxns()
    adminAPI.getSettings()
      .then(r => setAdvancePct(r.data.settings?.advancePercentage || 10))
      .catch(() => {})
  }, [loadTxns])

  const handleCancel = async (txId, matName) => {
    if (!window.confirm(`Cancel transaction for "${matName}"? This cannot be undone.`)) return
    setCancelling(txId)
    try {
      await transactionsAPI.cancel(txId)
      toast.success('Transaction cancelled')
      loadTxns()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to cancel')
    } finally {
      setCancelling(null)
    }
  }

  const handleDeleteTransaction = async (txId) => {
    if (!window.confirm(`Permanently delete transaction #${String(txId).slice(-6).toUpperCase()}? This action cannot be undone.`)) return
    setDeletingTx(txId)
    try {
      await adminAPI.deleteTransaction(txId)
      toast.success('Transaction permanently deleted')
      loadTxns()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to delete transaction')
    } finally {
      setDeletingTx(null)
    }
  }

  const handlePurgeOrphaned = async () => {
    if (!window.confirm('Are you sure you want to purge all orphaned transactions where seller or buyer accounts have been deleted?')) return
    setPurgingOrphaned(true)
    try {
      const res = await adminAPI.cleanupOrphanedTransactions()
      toast.success(res.data?.message || 'Purged orphaned transactions')
      loadTxns()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to purge orphaned transactions')
    } finally {
      setPurgingOrphaned(false)
    }
  }

  const handleSavePct = async () => {
    const pct = Number(advancePct)
    if (!Number.isFinite(pct) || pct < 1 || pct > 100) {
      toast.error('Advance percentage must be between 1% and 100%')
      return
    }
    setSavingPct(true)
    try {
      await adminAPI.updateSettings({ advancePercentage: pct })
      toast.success(`Advance percentage set to ${pct}%`)
      setShowSettings(false)
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to update')
    } finally {
      setSavingPct(false)
    }
  }

  /* ── Open Resolution Modal ── */
  const openResolution = (tx) => {
    setResolutionModal({
      isOpen: true,
      tx,
      decision: 'adjust_weight',
      adjustedWeight: tx.finalWeighment || tx.originalListedQuantity || tx.quantity || '',
      adminNotes: '',
      submitting: false,
      errors: {},
    })
  }

  /* ── Submit Admin Dispute Resolution ── */
  const handleSubmitResolution = async (e) => {
    e?.preventDefault()
    const { tx, decision, adjustedWeight, adminNotes } = resolutionModal
    if (!tx) return

    const nextErrors = {}
    if (!adminNotes || adminNotes.trim().length < 5) {
      nextErrors.adminNotes = 'Please enter an explanation note (at least 5 characters) for audit purposes'
    }

    if (decision === 'adjust_weight') {
      const w = Number(adjustedWeight)
      if (!Number.isFinite(w) || w <= 0) {
        nextErrors.adjustedWeight = 'Please enter a valid positive adjusted weight'
      }
    }

    const firstErr = Object.values(nextErrors).find(Boolean)
    if (firstErr) {
      setResolutionModal(prev => ({ ...prev, errors: nextErrors }))
      toast.error(firstErr)
      return
    }

    setResolutionModal(prev => ({ ...prev, submitting: true, errors: {} }))
    try {
      await adminAPI.resolveWeightDispute(tx._id, {
        decision,
        adjustedWeight: decision === 'adjust_weight' ? Number(adjustedWeight) : undefined,
        adminNotes: adminNotes.trim(),
      })
      toast.success('Dispute resolved successfully! Both parties have been notified.')
      setResolutionModal({ isOpen: false, tx: null, decision: 'adjust_weight', adjustedWeight: '', adminNotes: '', submitting: false, errors: {} })
      loadTxns()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to resolve dispute')
      setResolutionModal(prev => ({ ...prev, submitting: false }))
    }
  }

  // Filter transactions strictly using backend reconciled state
  const filtered = useMemo(() => {
    if (filter === 'all') return txns
    if (filter === 'awaiting_weight') return txns.filter(t => !getReconciled(t)?.isWeightSubmitted && !getReconciled(t)?.isWeightConfirmed && !getReconciled(t)?.isWeightDisputed && !getReconciled(t)?.isCompleted)
    if (filter === 'weight_submitted') return txns.filter(t => getReconciled(t)?.isWeightSubmitted)
    if (filter === 'weight_disputed') return txns.filter(t => t.weightVerificationStatus === 'weight_disputed')
    if (filter === 'admin_review') return txns.filter(t => t.weightVerificationStatus === 'admin_review')
    if (filter === 'weight_confirmed') return txns.filter(t => getReconciled(t)?.isWeightConfirmed)
    if (filter === 'pending_confirmations') return txns.filter(t => {
      const r = getReconciled(t)
      return r && !r.isCompleted && r.unifiedStatus !== 'CANCELLED' && (!r.confirmations?.confirmedByBuyer || !r.confirmations?.confirmedBySeller)
    })
    if (filter === 'balance_pending') return txns.filter(t => {
      const r = getReconciled(t)
      return ['PAYMENT_PENDING', 'BALANCE_VERIFICATION_PENDING', 'ADVANCE_VERIFICATION_PENDING'].includes(r?.unifiedStatus)
    })
    if (filter === 'completed') return txns.filter(t => getReconciled(t)?.isCompleted)
    return txns
  }, [txns, filter])

  // Key metrics
  const disputeCount = useMemo(() => txns.filter(t => getReconciled(t)?.isWeightDisputed).length, [txns])
  const awaitingBuyerCount = useMemo(() => txns.filter(t => getReconciled(t)?.isWeightSubmitted).length, [txns])
  const awaitingSellerWeightCount = useMemo(() => txns.filter(t => !getReconciled(t)?.isWeightSubmitted && !getReconciled(t)?.isWeightConfirmed && !getReconciled(t)?.isWeightDisputed && !getReconciled(t)?.isCompleted).length, [txns])
  const weightConfirmedCount = useMemo(() => txns.filter(t => getReconciled(t)?.isWeightConfirmed).length, [txns])
  const pendingConfirmationsCount = useMemo(() => txns.filter(t => {
    const r = getReconciled(t)
    return r && !r.isCompleted && r.unifiedStatus !== 'CANCELLED' && (!r.confirmations?.confirmedByBuyer || !r.confirmations?.confirmedBySeller)
  }).length, [txns])
  const balancePendingCount = useMemo(() => txns.filter(t => ['PAYMENT_PENDING', 'BALANCE_VERIFICATION_PENDING', 'ADVANCE_VERIFICATION_PENDING'].includes(getReconciled(t)?.unifiedStatus)).length, [txns])
  const completedCount = useMemo(() => txns.filter(t => getReconciled(t)?.isCompleted).length, [txns])
  const excessAdvanceCount = useMemo(() => txns.filter(t => t.excessAdvanceReview).length, [txns])
  const orphanedCount = useMemo(() => txns.filter(t => !t.seller || !t.buyer).length, [txns])

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* ── Top Header & Settings ── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: '1.5rem', fontWeight: 800, margin: '0 0 4px 0', letterSpacing: '-0.02em' }}>
            Weight Verification & Dispute Management
          </h2>
          <p style={{ fontSize: '0.875rem', color: 'var(--text-muted)', margin: 0 }}>
            Audit seller-measured weights, inspect weighing slips, and resolve weight disputes across the platform.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {orphanedCount > 0 && (
            <button
              className="btn btn-danger btn-sm"
              onClick={handlePurgeOrphaned}
              disabled={purgingOrphaned}
              title="Delete transactions where the seller or buyer account has been deleted"
              style={{ display: 'flex', alignItems: 'center', gap: 6 }}
            >
              {purgingOrphaned ? <Loader2 size={14} className="sb-spin" /> : <Trash2 size={14} />}
              Purge {orphanedCount} Orphaned Record{orphanedCount > 1 ? 's' : ''}
            </button>
          )}
          <button className="btn btn-secondary btn-sm" onClick={() => setShowSettings(s => !s)} title="Platform payment settings">
            <Settings size={14} /> Platform Rules
          </button>
        </div>
      </div>

      {/* Advance percentage config */}
      {showSettings && (
        <div className="card" style={{ padding: 18, background: 'var(--bg-secondary)', display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          <label style={{ fontSize: '0.875rem', fontWeight: 700 }}>Advance Escrow Percentage:</label>
          <input
            className="form-input"
            type="number"
            min={1}
            max={100}
            value={advancePct}
            onChange={e => setAdvancePct(e.target.value)}
            style={{ width: 80 }}
          />
          <span style={{ fontSize: '0.825rem', color: 'var(--text-muted)' }}>% of total lot value locked on winning auction (default: 10%)</span>
          <button className="btn btn-primary btn-sm" onClick={handleSavePct} disabled={savingPct}>
            {savingPct ? <Loader2 size={14} className="sb-spin" /> : 'Save Setting'}
          </button>
        </div>
      )}

      {/* ── High-Level Alert Banners for Disputes or Excess Advance ── */}
      {disputeCount > 0 && (
        <div style={{
          background: '#fef2f2',
          border: '1.5px solid #f87171',
          borderRadius: 12,
          padding: '14px 20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, color: '#991b1b' }}>
            <AlertTriangle size={20} />
            <div>
              <strong style={{ fontSize: '0.95rem' }}>{disputeCount} Weight Dispute{disputeCount > 1 ? 's' : ''} Awaiting Administrative Review</strong>
              <div style={{ fontSize: '0.8rem', color: '#7f1d1d' }}>
                Settlement is paused for these transactions. Review submitted scale evidence and enter resolution or adjusted weight.
              </div>
            </div>
          </div>
          <button
            className="btn btn-danger btn-sm"
            onClick={() => setFilter('weight_disputed')}
            style={{ fontWeight: 700 }}
          >
            Filter Disputed
          </button>
        </div>
      )}

      {excessAdvanceCount > 0 && (
        <div style={{
          background: '#fffbeb',
          border: '1px solid #fde68a',
          borderRadius: 12,
          padding: '12px 18px',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          color: '#92400e',
          fontSize: '0.85rem',
        }}>
          <Info size={18} />
          <span>
            <strong>Excess Advance Review:</strong> {excessAdvanceCount} transaction(s) have verified advance payments that exceed the final confirmed weight amount. Manual refund authorization required under ScrapBid refund policy.
          </span>
        </div>
      )}

      {/* ── Filter Bar ── */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', background: 'var(--bg-secondary)', padding: 6, borderRadius: 12, border: '1px solid var(--border-light)' }}>
        <button className={`btn btn-sm ${filter === 'all' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setFilter('all')}>
          All ({txns.length})
        </button>
        <button className={`btn btn-sm ${filter === 'weight_disputed' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setFilter('weight_disputed')} style={disputeCount > 0 ? { color: filter === 'weight_disputed' ? '#fff' : '#dc2626', fontWeight: 700 } : {}}>
          Weight Disputed ({txns.filter(t => t.weightVerificationStatus === 'weight_disputed').length})
        </button>
        <button className={`btn btn-sm ${filter === 'admin_review' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setFilter('admin_review')}>
          Awaiting Admin Review ({txns.filter(t => t.weightVerificationStatus === 'admin_review').length})
        </button>
        <button className={`btn btn-sm ${filter === 'pending_confirmations' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setFilter('pending_confirmations')}>
          Pending Confirmations ({pendingConfirmationsCount})
        </button>
        <button className={`btn btn-sm ${filter === 'weight_submitted' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setFilter('weight_submitted')}>
          Awaiting Buyer Weight ({awaitingBuyerCount})
        </button>
        <button className={`btn btn-sm ${filter === 'awaiting_weight' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setFilter('awaiting_weight')}>
          Awaiting Seller Weight ({awaitingSellerWeightCount})
        </button>
        <button className={`btn btn-sm ${filter === 'weight_confirmed' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setFilter('weight_confirmed')}>
          Weight Confirmed ({weightConfirmedCount})
        </button>
        <button className={`btn btn-sm ${filter === 'balance_pending' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setFilter('balance_pending')}>
          Settlement Pending ({balancePendingCount})
        </button>
        <button className={`btn btn-sm ${filter === 'completed' ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setFilter('completed')}>
          Completed ({completedCount})
        </button>
      </div>

      {/* ── Table View ── */}
      {loading ? (
        <div className="skeleton" style={{ height: 350, borderRadius: 'var(--radius-lg)' }} />
      ) : (
        <div className="table-wrapper card" style={{ padding: 0, overflowX: 'auto', border: '1px solid var(--border-light)' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.85rem' }}>
            <thead>
              <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1.5px solid var(--border-light)' }}>
                <th style={{ padding: '12px 14px' }}>Order ID</th>
                <th style={{ padding: '12px 14px' }}>Date &amp; Time</th>
                <th style={{ padding: '12px 14px' }}>Material</th>
                <th style={{ padding: '12px 14px' }}>Parties</th>
                <th style={{ padding: '12px 14px' }}>Rate &amp; Weight</th>
                <th style={{ padding: '12px 14px' }}>Order &amp; Weight Status</th>
                <th style={{ padding: '12px 14px' }}>Scrap · Payable · Payout · Comm</th>
                <th style={{ padding: '12px 14px' }}>Advance &amp; Balance</th>
                <th style={{ padding: '12px 14px' }}>Payment Status</th>
                <th style={{ padding: '12px 14px' }}>Confirmations</th>
                <th style={{ padding: '12px 14px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={11} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 40 }}>
                    No transactions match the selected filter.
                  </td>
                </tr>
              ) : (
                filtered.map(tx => {
                  const r = getReconciled(tx)
                  const isDisputed = r.isWeightDisputed
                  const origQty = r.initialQuantity
                  const unit = tx.unit || 'kg'
                  const winningRate = r.ratePerKg
                  const scrapVal = r.scrapValue
                  const c = r.confirmations || {}

                  return (
                    <tr
                      key={tx._id}
                      style={{
                        borderBottom: '1px solid var(--border-light)',
                        background: isDisputed ? 'rgba(239, 68, 68, 0.03)' : 'transparent',
                      }}
                    >
                      {/* Order ID */}
                      <td style={{ padding: '12px 14px', fontWeight: 700, fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                        <div>{tx.orderId || `#${String(tx._id).slice(-6).toUpperCase()}`}</div>
                        <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 400 }}>
                          #{String(tx._id).slice(-6).toUpperCase()}
                        </div>
                      </td>

                      {/* Date & Time */}
                      <td style={{ padding: '12px 14px', whiteSpace: 'nowrap', fontSize: '0.78rem' }}>
                        <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                          {tx.createdAt ? format(new Date(tx.createdAt), 'dd MMM yyyy') : '—'}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                          {tx.createdAt ? format(new Date(tx.createdAt), 'hh:mm:ss a') : '—'}
                        </div>
                        {tx.completedAt && (
                          <div style={{ fontSize: '0.68rem', color: '#166534', marginTop: 2, fontWeight: 600 }}>
                            Settled: {format(new Date(tx.completedAt), 'dd MMM, hh:mm a')}
                          </div>
                        )}
                      </td>

                      {/* Material */}
                      <td style={{ padding: '12px 14px' }}>
                        <strong>{tx.material?.name || '—'}</strong>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                          {tx.material?.category || 'General'}
                        </div>
                      </td>

                      {/* Parties */}
                      <td style={{ padding: '12px 14px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                          <strong>S:</strong>
                          {tx.seller ? (
                            <span>{tx.seller.businessName || tx.seller.name}</span>
                          ) : (
                            <span style={{ color: '#dc2626', fontSize: '0.72rem', background: '#fee2e2', padding: '1px 5px', borderRadius: 4, fontWeight: 600 }}>
                              Deleted Seller
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--text-secondary)', marginTop: 2 }}>
                          <strong>B:</strong>
                          {tx.buyer ? (
                            <span>{tx.buyer.businessName || tx.buyer.name}</span>
                          ) : (
                            <span style={{ color: '#dc2626', fontSize: '0.72rem', background: '#fee2e2', padding: '1px 5px', borderRadius: 4, fontWeight: 600 }}>
                              Deleted Buyer
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Rate & Weight */}
                      <td style={{ padding: '12px 14px' }}>
                        <div>₹{winningRate.toLocaleString('en-IN')}/{unit}</div>
                        <div style={{ fontSize: '0.75rem', color: r.hasVerifiedOrSubmittedWeight ? '#1e40af' : 'var(--text-muted)', fontWeight: r.hasVerifiedOrSubmittedWeight ? 700 : 400 }}>
                          {r.hasVerifiedOrSubmittedWeight ? `Verified: ${r.effectiveWeight} ${unit}` : `Lot: ${origQty} ${unit}`}
                        </div>
                        {tx.weighmentEvidence && (
                          <button
                            type="button"
                            onClick={() => setEvidenceModal({
                              isOpen: true,
                              title: `Weighing Slip - ${tx.orderId || `#${String(tx._id).slice(-6).toUpperCase()}`}`,
                              url: tx.weighmentEvidence,
                              notes: `Seller Recorded: ${r.effectiveWeight} ${unit}`,
                            })}
                            style={{ border: 'none', background: 'transparent', color: '#2563eb', padding: 0, fontSize: '0.72rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 2, marginTop: 2 }}
                          >
                            <FileCheck size={12} /> View Slip
                          </button>
                        )}
                      </td>

                      {/* Order & Weight Status */}
                      <td style={{ padding: '12px 14px' }}>
                        <span className={`badge ${r.isCompleted ? 'badge-green' : isDisputed ? 'badge-red' : 'badge-blue'}`} style={{ display: 'inline-block', marginBottom: 4 }}>
                          {r.statusLabel}
                        </span>
                        <div>
                          <span className={`badge ${WEIGHT_BADGE[tx.weightVerificationStatus] || 'badge-gray'}`}>
                            {WEIGHT_LABEL[tx.weightVerificationStatus] || tx.weightVerificationStatus || 'Awaiting Weight'}
                          </span>
                        </div>
                        {tx.excessAdvanceReview && (
                          <div style={{ fontSize: '0.7rem', color: '#b45309', fontWeight: 700, marginTop: 2 }}>
                            ⚠ Excess Advance Review
                          </div>
                        )}
                      </td>

                      {/* Scrap · Payable · Payout · Comm */}
                      <td style={{ padding: '12px 14px', minWidth: 205 }}>
                        <div style={{ fontSize: '0.78rem' }}>Scrap Value: <strong>{fmtCurrency(scrapVal)}</strong></div>
                        <div style={{ fontSize: '0.75rem', color: '#1e40af' }}>
                          Buyer Payable: <strong>{fmtCurrency(r.totalBuyerPayable)}</strong> (+{r.buyerCommissionRate}%: {fmtCurrency(r.buyerCommission)})
                        </div>
                        <div style={{ fontSize: '0.75rem', color: '#166534' }}>
                          Seller Payout: <strong>{fmtCurrency(r.sellerPayout)}</strong> (−{r.sellerCommissionRate}%: {fmtCurrency(r.sellerCommission)})
                        </div>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 3, padding: '2px 6px', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 4, fontSize: '0.72rem', color: '#166534', fontWeight: 700 }}>
                          Admin Comm: {fmtCurrency(r.totalCommission)} ({r.buyerCommissionRate + r.sellerCommissionRate}%)
                        </div>
                      </td>

                      {/* Advance & Balance (Reconciled Buyer & Seller) */}
                      <td style={{ padding: '12px 14px', minWidth: 185, fontSize: '0.75rem' }}>
                        {r.settlementMode === 'single' ? (
                          <div>
                            <div><strong>Single Settlement</strong></div>
                            <div style={{ color: r.isCompleted ? '#16a34a' : '#b45309', fontWeight: 700 }}>
                              {r.isCompleted ? `✅ Buyer Paid ${fmtCurrency(r.buyerPaidTotal)}` : `Due ${fmtCurrency(r.buyerOutstandingBalance)}`}
                            </div>
                            <div style={{ color: 'var(--text-muted)' }}>Seller Net: {fmtCurrency(r.sellerPayout)}</div>
                          </div>
                        ) : (
                          <div>
                            <div>
                              <strong>{r.advancePercentage}% Adv:</strong>{' '}
                              {r.isAdvancePaidVerified ? (
                                <span style={{ color: '#16a34a', fontWeight: 700 }}>✅ {fmtCurrency(r.buyerAdvanceAmount)}</span>
                              ) : r.isAdvanceSubmittedAwaitingSeller ? (
                                <span style={{ color: '#d97706', fontWeight: 700 }}>⏳ {fmtCurrency(r.buyerAdvanceAmount)} (Verify)</span>
                              ) : (
                                <span style={{ color: 'var(--text-muted)' }}>{fmtCurrency(r.buyerAdvanceAmount)} (Due)</span>
                              )}
                              <span style={{ color: 'var(--text-muted)' }}> · S: {fmtCurrency(r.sellerAdvanceAmount)}</span>
                            </div>
                            <div style={{ marginTop: 3 }}>
                              <strong>Bal ({100 - r.advancePercentage}%):</strong>{' '}
                              {r.isBalancePaidVerified ? (
                                <span style={{ color: '#16a34a', fontWeight: 700 }}>✅ {fmtCurrency(r.buyerBalanceAmount)}</span>
                              ) : r.isBalanceSubmittedAwaitingSeller ? (
                                <span style={{ color: '#d97706', fontWeight: 700 }}>⏳ {fmtCurrency(r.buyerBalanceAmount)} (Verify)</span>
                              ) : (
                                <span style={{ color: '#d97706', fontWeight: 700 }}>{fmtCurrency(r.buyerBalanceAmount)} (Due)</span>
                              )}
                              <span style={{ color: 'var(--text-muted)' }}> · S: {fmtCurrency(r.sellerBalanceAmount)}</span>
                            </div>
                            <div style={{ marginTop: 2, fontSize: '0.7rem', color: r.buyerOutstandingBalance === 0 ? '#166534' : '#b45309', fontWeight: 700 }}>
                              Outstanding: {fmtCurrency(r.buyerOutstandingBalance)}
                            </div>
                          </div>
                        )}
                      </td>

                      {/* Payment Status */}
                      <td style={{ padding: '12px 14px', fontSize: '0.76rem' }}>
                        <span className={`badge ${r.isCompleted ? 'badge-green' : r.isAdvanceSubmittedAwaitingSeller || r.isBalanceSubmittedAwaitingSeller ? 'badge-amber' : r.isAdvancePaidVerified ? 'badge-blue' : 'badge-gray'}`}>
                          {r.paymentStatusLabel}
                        </span>
                        {(tx.balancePaymentMethod || tx.paymentMethod || tx.advancePaymentMethod) && (tx.balancePaymentMethod || tx.paymentMethod || tx.advancePaymentMethod) !== 'none' && (
                          <div style={{ fontSize: '0.68rem', color: '#2563eb', fontWeight: 600, textTransform: 'uppercase', marginTop: 3 }}>
                            via {tx.balancePaymentMethod && tx.balancePaymentMethod !== 'none' ? tx.balancePaymentMethod : (tx.paymentMethod && tx.paymentMethod !== 'none' ? tx.paymentMethod : tx.advancePaymentMethod)}
                          </div>
                        )}
                      </td>

                      {/* Confirmations */}
                      <td style={{ padding: '12px 14px', fontSize: '0.75rem', minWidth: 170 }}>
                        <div>
                          <strong>Buyer:</strong>{' '}
                          {c.confirmedByBuyer ? (
                            <span style={{ color: '#16a34a', fontWeight: 700 }}>✅ Confirmed</span>
                          ) : (
                            <span style={{ color: '#b45309' }}>⏳ {c.buyerPendingReason}</span>
                          )}
                        </div>
                        <div style={{ marginTop: 3 }}>
                          <strong>Seller:</strong>{' '}
                          {c.confirmedBySeller ? (
                            <span style={{ color: '#16a34a', fontWeight: 700 }}>✅ Confirmed</span>
                          ) : (
                            <span style={{ color: '#b45309' }}>⏳ {c.sellerPendingReason}</span>
                          )}
                        </div>
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '12px 14px', textAlign: 'right' }}>
                        <div style={{ display: 'flex', gap: 6, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
                          {/* Process Excess Refund Button */}
                          {(tx.paymentStatus === 'refund_pending' || (tx.excessAdvanceReview && tx.refund?.status !== 'processed')) && (
                            <button
                              className="btn btn-primary btn-sm"
                              style={{ background: '#d97706', borderColor: '#d97706', fontWeight: 700, fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                              onClick={() => handleProcessRefund(tx)}
                              title="Process excess advance refund to buyer"
                            >
                              <RotateCcw size={13} /> Process Refund ({fmtCurrency(tx.refund?.amount || tx.excessAdvanceAmount)})
                            </button>
                          )}

                          {/* Bidding History (First -> Highest Bidder) */}
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setBidHistoryModalTx(tx)}
                            title="View bidding history from first bidder to highest bidder with business details"
                            style={{ padding: '4px 8px', display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.75rem' }}
                          >
                            <Gavel size={13} /> Bids ({Array.isArray(tx.bidHistory) ? tx.bidHistory.length : 0})
                          </button>

                          {/* View Receipt Button */}
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setReceiptModal({ isOpen: true, tx })}
                            title="View B2B Invoice & Settlement Receipt"
                            style={{ padding: '4px 8px', display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: '0.75rem' }}
                          >
                            <Printer size={13} /> Receipt
                          </button>

                          {/* Resolve / Review dispute button */}
                          {isDisputed ? (
                            <button
                              className="btn btn-danger btn-sm"
                              onClick={() => openResolution(tx)}
                              style={{ fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                            >
                              <ShieldCheck size={13} /> Resolve Dispute
                            </button>
                          ) : (
                            <button
                              className="btn btn-secondary btn-sm"
                              onClick={() => openResolution(tx)}
                              title="Audit or manually adjust weight"
                              style={{ fontSize: '0.75rem' }}
                            >
                              Audit Weight
                            </button>
                          )}

                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            onClick={() => setHistoryModalTx(tx)}
                            title="Audit history"
                            style={{ padding: '4px 8px' }}
                          >
                            <History size={13} />
                          </button>

                          {['advance_pending', 'advance_paid'].includes(tx.paymentStatus) && (
                            <button
                              className="btn btn-ghost btn-sm"
                              disabled={cancelling === tx._id}
                              onClick={() => handleCancel(tx._id, tx.material?.name)}
                              title="Cancel transaction"
                              style={{ color: '#d97706', padding: '4px 8px' }}
                            >
                              <X size={13} />
                            </button>
                          )}

                          <button
                            type="button"
                            className="btn btn-ghost btn-sm"
                            disabled={deletingTx === tx._id}
                            onClick={() => handleDeleteTransaction(tx._id)}
                            title="Permanently delete transaction"
                            style={{ color: '#dc2626', padding: '4px 8px' }}
                          >
                            {deletingTx === tx._id ? <Loader2 size={13} className="sb-spin" /> : <Trash2 size={13} />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {/* ── Admin Dispute Resolution Modal (Requirement 5) ── */}
      {resolutionModal.isOpen && resolutionModal.tx && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={() => setResolutionModal({ ...resolutionModal, isOpen: false })}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: 16,
              maxWidth: 650,
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)',
              border: '1px solid var(--border-light)',
            }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <ShieldCheck size={20} color="#166534" />
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800 }}>
                  Admin Weight Audit & Dispute Resolution
                </h3>
              </div>
              <button
                className="btn btn-ghost btn-icon"
                onClick={() => setResolutionModal({ ...resolutionModal, isOpen: false })}
              >
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmitResolution} style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
              {/* Transaction Summary Card */}
              <div style={{ background: '#f8fafc', padding: 14, borderRadius: 10, border: '1px solid #e2e8f0', fontSize: '0.85rem' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 10 }}>
                  <div>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', display: 'block' }}>Material</span>
                    <strong>{resolutionModal.tx.material?.name || '—'}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', display: 'block' }}>Winning Bid Rate</span>
                    <strong>₹{resolutionModal.tx.bidAmount?.toLocaleString('en-IN')}/{resolutionModal.tx.unit || 'kg'}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', display: 'block' }}>Listed Quantity</span>
                    <strong>{resolutionModal.tx.originalListedQuantity || resolutionModal.tx.quantity || 1} {resolutionModal.tx.unit || 'kg'}</strong>
                  </div>
                  <div>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.75rem', display: 'block' }}>Seller-Measured Weight</span>
                    <strong style={{ color: '#1e40af' }}>{resolutionModal.tx.finalWeighment ? `${resolutionModal.tx.finalWeighment} ${resolutionModal.tx.unit || 'kg'}` : 'Not submitted'}</strong>
                  </div>
                </div>

                {resolutionModal.tx.weighmentEvidence && (
                  <div style={{ marginTop: 10 }}>
                    <a
                      href={getImageUrl(resolutionModal.tx.weighmentEvidence)}
                      target="_blank"
                      rel="noreferrer"
                      style={{ color: '#2563eb', fontSize: '0.8rem', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    >
                      <ExternalLink size={13} /> View Seller's Weighing Scale Slip
                    </a>
                  </div>
                )}
              </div>

              {/* Dispute Details if raised */}
              {resolutionModal.tx.dispute?.isDisputed && (
                <div style={{ background: '#fef2f2', padding: 14, borderRadius: 10, border: '1px solid #fecaca', fontSize: '0.85rem' }}>
                  <div style={{ color: '#991b1b', fontWeight: 700, marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <AlertTriangle size={15} /> Buyer Dispute Argument:
                  </div>
                  <div style={{ color: '#7f1d1d', fontStyle: 'italic', marginBottom: 6 }}>
                    "{resolutionModal.tx.dispute.reason}"
                  </div>
                  {resolutionModal.tx.dispute.evidence && (
                    <a
                      href={getImageUrl(resolutionModal.tx.dispute.evidence)}
                      target="_blank"
                      rel="noreferrer"
                      style={{ color: '#2563eb', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: 4 }}
                    >
                      <ExternalLink size={13} /> Inspect Buyer's Attached Proof
                    </a>
                  )}

                  {resolutionModal.tx.dispute.sellerResponse && (
                    <div style={{ marginTop: 10, paddingTop: 10, borderTop: '1px solid #fecaca' }}>
                      <div style={{ color: '#1e3a8a', fontWeight: 700, marginBottom: 2 }}>Seller's Response / Rebuttal:</div>
                      <div style={{ color: '#1e40af' }}>"{resolutionModal.tx.dispute.sellerResponse}"</div>
                      {resolutionModal.tx.dispute.sellerEvidence && (
                        <a
                          href={getImageUrl(resolutionModal.tx.dispute.sellerEvidence)}
                          target="_blank"
                          rel="noreferrer"
                          style={{ color: '#2563eb', fontSize: '0.8rem', display: 'inline-flex', alignItems: 'center', gap: 4, marginTop: 4 }}
                        >
                          <ExternalLink size={13} /> Inspect Seller's Rebuttal Proof
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Resolution Decision Choice */}
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 700, marginBottom: 8 }}>
                  Administrator Decision:
                </label>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="decision"
                      value="adjust_weight"
                      checked={resolutionModal.decision === 'adjust_weight'}
                      onChange={e => setResolutionModal({ ...resolutionModal, decision: e.target.value })}
                    />
                    <span>Enter Adjusted Final Weight</span>
                  </label>

                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="decision"
                      value="accept_seller_weight"
                      checked={resolutionModal.decision === 'accept_seller_weight'}
                      onChange={e => setResolutionModal({ ...resolutionModal, decision: e.target.value })}
                    />
                    <span>Accept Seller's Submitted Weight</span>
                  </label>

                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.85rem', cursor: 'pointer' }}>
                    <input
                      type="radio"
                      name="decision"
                      value="request_evidence"
                      checked={resolutionModal.decision === 'request_evidence'}
                      onChange={e => setResolutionModal({ ...resolutionModal, decision: e.target.value })}
                    />
                    <span>Request Additional Evidence</span>
                  </label>
                </div>
              </div>

              {/* Adjusted Weight Input (if selected) */}
              {resolutionModal.decision === 'adjust_weight' && (
                <div>
                  <label style={{ display: 'block', fontSize: '0.825rem', fontWeight: 700, marginBottom: 4 }}>
                    Confirmed Adjusted Final Weight ({resolutionModal.tx.unit || 'kg'}) <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    className={`form-input ${resolutionModal.errors?.adjustedWeight ? 'form-input-error' : ''}`}
                    value={resolutionModal.adjustedWeight}
                    onChange={e => setResolutionModal(prev => ({
                      ...prev,
                      adjustedWeight: e.target.value,
                      errors: { ...prev.errors, adjustedWeight: '' },
                    }))}
                    placeholder="Enter confirmed weight"
                    aria-invalid={Boolean(resolutionModal.errors?.adjustedWeight)}
                  />
                  {resolutionModal.errors?.adjustedWeight && (
                    <div className="form-error">{resolutionModal.errors.adjustedWeight}</div>
                  )}
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 2, display: 'block' }}>
                    Calculated final amount will be: ₹{(Number(resolutionModal.adjustedWeight || 0) * (resolutionModal.tx.bidAmount || 0)).toLocaleString('en-IN')}
                  </span>
                </div>
              )}

              {/* Mandatory Explanation Notes */}
              <div>
                <label style={{ display: 'block', fontSize: '0.825rem', fontWeight: 700, marginBottom: 4 }}>
                  Mandatory Auditable Explanation / Ruling <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <textarea
                  className={`form-input ${resolutionModal.errors?.adminNotes ? 'form-input-error' : ''}`}
                  rows={3}
                  required
                  placeholder="Explain the justification for this ruling (will be permanently stored in audit trail and notified to both parties)..."
                  value={resolutionModal.adminNotes}
                  onChange={e => setResolutionModal(prev => ({
                    ...prev,
                    adminNotes: e.target.value,
                    errors: { ...prev.errors, adminNotes: '' },
                  }))}
                  aria-invalid={Boolean(resolutionModal.errors?.adminNotes)}
                />
                {resolutionModal.errors?.adminNotes && (
                  <div className="form-error">{resolutionModal.errors.adminNotes}</div>
                )}
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, marginTop: 10 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setResolutionModal({ ...resolutionModal, isOpen: false })}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={resolutionModal.submitting || !resolutionModal.adminNotes.trim()}
                  style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}
                >
                  {resolutionModal.submitting ? <Loader2 size={14} className="sb-spin" /> : <CheckCircle2 size={14} />}
                  Confirm & Apply Resolution
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ── Evidence Modal ── */}
      <EvidenceModal
        isOpen={evidenceModal.isOpen}
        onClose={() => setEvidenceModal({ ...evidenceModal, isOpen: false })}
        title={evidenceModal.title}
        evidenceUrl={evidenceModal.url}
        notes={evidenceModal.notes}
      />

      {/* ── Audit Trail Modal ── */}
      {historyModalTx && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={() => setHistoryModalTx(null)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: 16,
              maxWidth: 600,
              width: '100%',
              maxHeight: '85vh',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)',
            }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <History size={18} color="#166534" />
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>Weight & Settlement Audit History</h3>
              </div>
              <button className="btn btn-ghost btn-icon" onClick={() => setHistoryModalTx(null)}>
                <X size={20} />
              </button>
            </div>

            <div style={{ padding: 20, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {(!historyModalTx.weightAuditTrail || historyModalTx.weightAuditTrail.length === 0) ? (
                <p style={{ color: 'var(--text-muted)', margin: 0 }}>No weight audit events recorded yet.</p>
              ) : (
                historyModalTx.weightAuditTrail.map((item, idx) => (
                  <div key={idx} style={{ padding: 12, borderRadius: 8, background: '#f8fafc', border: '1px solid #e2e8f0' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                      <span style={{ fontWeight: 700, fontSize: '0.85rem', textTransform: 'capitalize', color: '#166534' }}>
                        {item.action?.replace('_', ' ')} ({item.role || 'user'})
                      </span>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        {item.timestamp ? format(new Date(item.timestamp), 'dd MMM yyyy, hh:mm a') : '—'}
                      </span>
                    </div>
                    {item.weight !== undefined && (
                      <div style={{ fontSize: '0.825rem', fontWeight: 600 }}>
                        Weight: {item.weight} {historyModalTx.unit || 'kg'}
                      </div>
                    )}
                    {item.notes && (
                      <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                        {item.notes}
                      </div>
                    )}
                    {item.evidence && (
                      <div style={{ marginTop: 6 }}>
                        <a href={getImageUrl(item.evidence)} target="_blank" rel="noreferrer" style={{ fontSize: '0.78rem', color: '#2563eb' }}>
                          View Attached Evidence Document →
                        </a>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border-light)', display: 'flex', justifyContent: 'flex-end' }}>
              <button className="btn btn-primary btn-sm" onClick={() => setHistoryModalTx(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Bidding History & Bidder Business Details Modal ── */}
      {bidHistoryModalTx && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 9999,
            background: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={() => setBidHistoryModalTx(null)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: 16,
              maxWidth: 760,
              width: '100%',
              maxHeight: '88vh',
              overflow: 'hidden',
              display: 'flex',
              flexDirection: 'column',
              boxShadow: '0 25px 50px -12px rgba(0,0,0,0.25)',
            }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ padding: '16px 20px', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Gavel size={18} color="#166534" />
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.08rem', fontWeight: 800 }}>
                    Bidding History (First Bidder → Highest Bidder)
                  </h3>
                  <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 2 }}>
                    {bidHistoryModalTx.orderId || `#${String(bidHistoryModalTx._id).slice(-6).toUpperCase()}`} · {bidHistoryModalTx.material?.name || 'Scrap Lot'} · Created{' '}
                    {bidHistoryModalTx.createdAt ? format(new Date(bidHistoryModalTx.createdAt), 'dd MMM yyyy, hh:mm:ss a') : '—'}
                  </div>
                </div>
              </div>
              <button className="btn btn-ghost btn-icon" onClick={() => setBidHistoryModalTx(null)}>
                <X size={20} />
              </button>
            </div>

            <div style={{ padding: 20, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 12 }}>
              {(!bidHistoryModalTx.bidHistory || bidHistoryModalTx.bidHistory.length === 0) ? (
                <p style={{ color: 'var(--text-muted)', margin: 0 }}>No bids recorded for this transaction lot.</p>
              ) : (
                bidHistoryModalTx.bidHistory.map((bid, idx, arr) => {
                  const isHighest = idx === arr.length - 1
                  const isFirst = idx === 0
                  const b = bid.bidder
                  const locationStr = [b?.address, b?.city, b?.state, b?.pincode].filter(Boolean).join(', ')

                  return (
                    <div
                      key={bid._id || idx}
                      style={{
                        padding: 14,
                        borderRadius: 12,
                        background: isHighest ? '#f0fdf4' : '#f8fafc',
                        border: isHighest ? '1.5px solid #86efac' : '1px solid #e2e8f0',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: 999,
                              fontSize: '0.72rem',
                              fontWeight: 800,
                              background: isHighest ? '#166534' : '#e2e8f0',
                              color: isHighest ? '#ffffff' : '#334155',
                            }}
                          >
                            #{idx + 1} {isHighest ? 'Highest / Winning Bid' : isFirst ? 'First Bid' : 'Bid'}
                          </span>
                          <span style={{ fontSize: '1rem', fontWeight: 900, color: isHighest ? '#166534' : '#0f172a' }}>
                            ₹{Number(bid.amount || 0).toLocaleString('en-IN')}/{bidHistoryModalTx.unit || 'kg'}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', fontWeight: 600 }}>
                          {bid.createdAt ? format(new Date(bid.createdAt), 'dd MMM yyyy, hh:mm:ss a') : '—'}
                        </div>
                      </div>

                      {b ? (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8, fontSize: '0.8rem', color: '#334155' }}>
                          <div>
                            <div style={{ fontSize: '0.7rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>Business Name</div>
                            <strong>{b.businessName || b.name || '—'}</strong>
                            {b.businessType && <span style={{ color: '#64748b' }}> ({b.businessType})</span>}
                          </div>
                          <div>
                            <div style={{ fontSize: '0.7rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>Contact / Authorized</div>
                            <div>{b.authorizedPerson || b.name || '—'}</div>
                            <div style={{ fontSize: '0.75rem', color: '#475569' }}>{b.phone || '—'} · {b.email || '—'}</div>
                          </div>
                          <div>
                            <div style={{ fontSize: '0.7rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>GSTIN / Reg No</div>
                            <div>{b.gstin || b.businessRegNo || 'Not provided'}</div>
                            {b.verificationStatus && (
                              <span style={{ fontSize: '0.7rem', fontWeight: 700, color: b.verificationStatus === 'approved' ? '#166534' : '#b45309' }}>
                                KYC: {b.verificationStatus}
                              </span>
                            )}
                          </div>
                          {locationStr && (
                            <div>
                              <div style={{ fontSize: '0.7rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>Business Address</div>
                              <div style={{ fontSize: '0.76rem' }}>{locationStr}</div>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div style={{ fontSize: '0.8rem', color: '#dc2626' }}>Bidder account unavailable or deleted.</div>
                      )}
                    </div>
                  )
                })
              )}
            </div>

            <div style={{ padding: '12px 20px', borderTop: '1px solid var(--border-light)', display: 'flex', justifyContent: 'flex-end' }}>
              <button className="btn btn-primary btn-sm" onClick={() => setBidHistoryModalTx(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Official Transaction Receipt Modal ── */}
      <TransactionReceiptModal
        isOpen={receiptModal.isOpen}
        tx={receiptModal.tx}
        onClose={() => setReceiptModal({ isOpen: false, tx: null })}
      />
    </div>
  )
}
