import React, { useEffect, useState, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { Gavel, Eye, Clock, CheckCircle2, AlertTriangle } from 'lucide-react'
import { materialsAPI } from '../../services/api'
import { formatDistanceToNow } from 'date-fns'
import toast from 'react-hot-toast'

export default function SellerLiveBids({ setTitle }) {
  useEffect(() => setTitle('Live Bids'), [])
  const [items,     setItems]     = useState([])
  const [loading,   setLoading]   = useState(true)
  const [accepting, setAccepting] = useState(null)

  const loadItems = useCallback(() => {
    setLoading(true)
    materialsAPI.getMine({ status: 'active', sold: 'false' })
      .then(r => {
        const raw = r.data.materials || []
        // Strictly filter to active, non-closed auctions
        const active = raw.filter(m => m.auction?.status === 'active' && !m.auction?.winner)
        setItems(active)
      })
      .catch(() => setItems([]))
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    loadItems()
  }, [loadItems])

  const handleAcceptBid = async (m) => {
    const highestBid = m.currentHighestBid
    const minReserve = m.minAcceptablePrice
    const isBelow = Boolean(minReserve && highestBid && Number(highestBid) < Number(minReserve))

    let confirmMsg = `Accept highest bid of ₹${highestBid?.toLocaleString()}/${m.unit} for "${m.name}"? This will close the auction and create a transaction.`

    if (isBelow) {
      confirmMsg = `⚠️ WARNING: This highest bid (₹${highestBid?.toLocaleString()}/${m.unit}) is BELOW your set Minimum Acceptable Price (₹${minReserve?.toLocaleString()}/${m.unit}) for "${m.name}".\n\nAre you sure you want to accept this lower price and finalize the sale?`
    }

    if (!window.confirm(confirmMsg)) return
    setAccepting(m._id)
    try {
      await materialsAPI.acceptBid(m._id)
      toast.success(`Bid accepted for ${m.name}! Auction closed and moved to Transactions.`)
      // Immediately remove accepted material from active live bids list
      setItems(prev => prev.filter(item => item._id !== m._id))
      loadItems()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to accept bid')
      loadItems()
    } finally {
      setAccepting(null)
    }
  }

  if (loading) return <div className="skeleton" style={{ height: 300, borderRadius: 'var(--radius-lg)' }} />

  if (items.length === 0) return (
    <div className="empty-state">
      <div className="empty-state-icon"><Gavel size={32} /></div>
      <h3>No live auctions</h3>
      <p>All bids have been accepted or no auctions are currently active. You can check your finalized deals in Transactions or Sold Materials.</p>
      <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 12 }}>
        <Link to="/seller/transactions" className="btn btn-secondary">View Transactions</Link>
        <Link to="/seller/sold" className="btn btn-secondary">Sold Materials</Link>
        <Link to="/seller/add" className="btn btn-primary">Add Material</Link>
      </div>
    </div>
  )

  return (
    <div>
      <h2 style={{ marginBottom: 20 }}>Live Bids</h2>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {items.map(m => {
          const isClosed = m.auction?.status === 'closed' || Boolean(m.auction?.winner)
          const isLive = m.auction?.status === 'active' && !isClosed

          return (
            <div key={m._id} className="card" style={{ padding: 20 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, flexWrap: 'wrap' }}>
                <div>
                  <div style={{ display: 'flex', gap: 8, marginBottom: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                    <span className={isLive ? "badge badge-green" : "badge badge-blue"}>
                      {isLive ? '● Live' : '✓ Closed / Sold'}
                    </span>
                    <span className="badge badge-gray">{m.category}</span>
                    {m.minAcceptablePrice && m.currentHighestBid && Number(m.currentHighestBid) < Number(m.minAcceptablePrice) && (
                      <span className="badge badge-amber" style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: '#fef3c7', color: '#92400e', border: '1px solid #fcd34d' }}>
                        <AlertTriangle size={11} /> Below Reserve (₹{m.minAcceptablePrice?.toLocaleString()})
                      </span>
                    )}
                  </div>
                  <h3 style={{ marginBottom: 4 }}>{m.name}</h3>
                  <div style={{ fontSize: '0.875rem', color: 'var(--text-muted)' }}>{m.quantity} {m.unit} · {m.location}</div>
                </div>
                <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Starting Price</div>
                    <div style={{ fontWeight: 800, fontSize: '1rem' }}>₹{m.startingPrice?.toLocaleString()}</div>
                  </div>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Highest Bid</div>
                    <div style={{ fontWeight: 800, fontSize: '1rem', color: 'var(--brand-primary)' }}>₹{m.currentHighestBid?.toLocaleString() || '—'}</div>
                  </div>
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Total Bids</div>
                    <div style={{ fontWeight: 800, fontSize: '1rem' }}>{m.bidsCount || 0}</div>
                  </div>
                  {m.auction?.endTime && isLive && (
                    <div style={{ textAlign: 'center' }}>
                      <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 600 }}>Ends In</div>
                      <div style={{ fontWeight: 600, fontSize: '0.9rem', color: 'var(--amber-600)', display: 'flex', alignItems: 'center', gap: 4 }}>
                        <Clock size={12} />{formatDistanceToNow(new Date(m.auction.endTime))}
                      </div>
                    </div>
                  )}
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <Link to={`/materials/${m._id}`} className="btn btn-ghost btn-sm">
                    <Eye size={14} /> View Details
                  </Link>
                  {isLive && m.currentHighestBid ? (
                    <button
                      className="btn btn-primary btn-sm"
                      onClick={() => handleAcceptBid(m)}
                      disabled={accepting === m._id}
                      title="Accept current highest bid and finalize deal"
                    >
                      {accepting === m._id ? 'Accepting...' : <><CheckCircle2 size={14} /> Accept Bid</>}
                    </button>
                  ) : isClosed ? (
                    <Link to="/seller/transactions" className="btn btn-secondary btn-sm" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                      <CheckCircle2 size={14} color="#16a34a" /> Deal Finalized · View Transaction
                    </Link>
                  ) : null}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
