import React, { useEffect, useState, useCallback, useMemo } from 'react'
import { ShieldAlert, Loader2, RefreshCw, CheckCircle2, Clock, IndianRupee, AlertTriangle } from 'lucide-react'
import toast from 'react-hot-toast'
import { qualityAPI } from '../../services/api'
import { getReconciled } from '../../utils/reconciledTransaction'
import QualityVerificationPanel, { QUALITY_STATUS_META } from '../common/QualityVerificationPanel'

export default function AdminQualityDisputes({ setTitle }) {
  const [disputes, setDisputes] = useState([])
  const [loading, setLoading] = useState(true)
  const [filter, setFilter] = useState('all')
  const [expandedId, setExpandedId] = useState(null)

  useEffect(() => {
    setTitle?.('Quality Disputes')
  }, [setTitle])

  const loadDisputes = useCallback(async () => {
    setLoading(true)
    try {
      const res = await qualityAPI.adminGetDisputes({ status: 'all' })
      setDisputes(res.data?.disputes || [])
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to load quality disputes.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadDisputes()
  }, [loadDisputes])

  const filtered = useMemo(() => {
    if (filter === 'all') return disputes
    if (filter === 'admin_review') {
      return disputes.filter((d) => d.qualityVerification?.status === 'admin_review')
    }
    if (filter === 'open') {
      return disputes.filter((d) =>
        ['dispute_open', 'seller_response_pending', 'seller_rejected', 'seller_accepted', 'admin_review'].includes(
          d.qualityVerification?.status
        )
      )
    }
    if (filter === 'resolved') {
      return disputes.filter((d) =>
        ['adjustment_approved', 'adjustment_rejected', 'quality_verified'].includes(d.qualityVerification?.status)
      )
    }
    return disputes
  }, [disputes, filter])

  const escalatedCount = useMemo(
    () => disputes.filter((d) => d.qualityVerification?.status === 'admin_review').length,
    [disputes]
  )
  const openCount = useMemo(
    () => disputes.filter((d) => getReconciled(d)?.isQualityDisputeOpen).length,
    [disputes]
  )

  return (
    <div style={{ maxWidth: 1200, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 style={{ fontSize: '1.45rem', fontWeight: 800, margin: '0 0 4px', letterSpacing: '-0.02em' }}>
            Scrap Quality Disputes &amp; Price Adjustments
          </h2>
          <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted, #64748b)' }}>
            Inspect original listing photos vs buyer-submitted yard evidence, weighment, and resolve quality deductions with full audit trail.
          </p>
        </div>

        <button type="button" className="btn btn-secondary btn-sm" onClick={loadDisputes} disabled={loading}>
          <RefreshCw size={14} className={loading ? 'sb-spin' : ''} /> Refresh
        </button>
      </div>

      {/* Filter Tabs */}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {[
          { key: 'all', label: `All Records (${disputes.length})` },
          { key: 'admin_review', label: `Needs Admin Review (${escalatedCount})` },
          { key: 'open', label: `Open Quality Issues (${openCount})` },
          { key: 'resolved', label: 'Resolved / Verified' },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            className={`btn btn-sm ${filter === tab.key ? 'btn-primary' : 'btn-secondary'}`}
            onClick={() => setFilter(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="card" style={{ padding: 48, textAlign: 'center', color: 'var(--text-muted)' }}>
          <Loader2 size={28} className="sb-spin" style={{ marginBottom: 8 }} />
          <div>Loading quality disputes...</div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="card" style={{ padding: 48, textAlign: 'center' }}>
          <CheckCircle2 size={36} color="#166534" style={{ marginBottom: 8 }} />
          <h3 style={{ margin: '0 0 4px', fontSize: '1.05rem', fontWeight: 800 }}>No Quality Disputes Found</h3>
          <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            There are no quality verification records matching this filter.
          </p>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {filtered.map((tx) => {
            const r = getReconciled(tx)
            const qv = tx.qualityVerification || {}
            const qStatus = qv.status || 'quality_check_pending'
            const meta = QUALITY_STATUS_META[qStatus] || QUALITY_STATUS_META.quality_check_pending
            const isOpen = expandedId === tx._id

            return (
              <div
                key={tx._id}
                className="card"
                style={{
                  padding: 0,
                  overflow: 'hidden',
                  border: qStatus === 'admin_review' ? '2px solid #dc2626' : '1px solid var(--border-light, #e2e8f0)',
                }}
              >
                <div
                  onClick={() => setExpandedId(isOpen ? null : tx._id)}
                  style={{
                    padding: '16px 20px',
                    cursor: 'pointer',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 12,
                  }}
                >
                  <div>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 4 }}>
                      <span
                        style={{
                          padding: '3px 9px',
                          borderRadius: 999,
                          background: meta.bg,
                          color: meta.color,
                          fontSize: '0.73rem',
                          fontWeight: 800,
                        }}
                      >
                        {meta.label}
                      </span>
                      <span style={{ fontFamily: 'monospace', fontSize: '0.76rem', color: '#64748b' }}>
                        {tx.orderId || `#${String(tx._id).slice(-6).toUpperCase()}`}
                      </span>
                    </div>
                    <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>
                      {tx.material?.name || 'Scrap Material Lot'}
                    </h4>
                    <div style={{ fontSize: '0.78rem', color: '#475569', marginTop: 4, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                      <span>Buyer: <strong>{tx.buyer?.businessName || tx.buyer?.name}</strong></span>
                      <span>•</span>
                      <span>Seller: <strong>{tx.seller?.businessName || tx.seller?.name}</strong></span>
                      <span>•</span>
                      <span>Winning Bid: <strong>₹{r.ratePerKg}/{tx.unit || 'kg'}</strong></span>
                      <span>•</span>
                      <span>Verified Weight: <strong>{r.effectiveWeight} {tx.unit || 'kg'}</strong></span>
                    </div>
                  </div>

                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: '0.72rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>
                      Original / Current Total
                    </div>
                    <div style={{ fontSize: '1.1rem', fontWeight: 900, color: '#0f172a' }}>
                      ₹{(r.originalScrapValue || 0).toLocaleString('en-IN')} → ₹{(r.scrapValue || 0).toLocaleString('en-IN')}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: '#2563eb', fontWeight: 700 }}>
                      {isOpen ? 'Hide Inspection ▲' : 'Inspect & Resolve ▼'}
                    </div>
                  </div>
                </div>

                {isOpen && (
                  <div style={{ borderTop: '1px solid #e2e8f0', padding: 18, background: '#f8fafc' }}>
                    <QualityVerificationPanel
                      tx={tx}
                      role="admin"
                      onUpdated={(updatedTx) => {
                        if (updatedTx?._id) {
                          setDisputes((prev) => prev.map((d) => (d._id === updatedTx._id ? updatedTx : d)))
                        } else {
                          loadDisputes()
                        }
                      }}
                    />
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
