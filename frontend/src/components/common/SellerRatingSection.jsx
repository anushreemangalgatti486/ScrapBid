import React, { useEffect, useState } from 'react'
import { Star, MessageSquare, CheckCircle2, Loader2 } from 'lucide-react'
import { format } from 'date-fns'
import toast from 'react-hot-toast'
import { qualityAPI } from '../../services/api'

export function SellerRatingBadge({ average = 0, count = 0, compact = false }) {
  const numAvg = Number(average) || 0
  const numCount = Number(count) || 0

  if (numCount === 0) {
    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
          fontSize: compact ? '0.72rem' : '0.8rem',
          color: '#64748b',
          fontWeight: 600,
        }}
      >
        <Star size={compact ? 12 : 14} color="#94a3b8" /> No ratings yet
      </span>
    )
  }

  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        padding: compact ? '2px 7px' : '3px 10px',
        borderRadius: 999,
        background: '#fefce8',
        border: '1px solid #fde047',
        color: '#854d0e',
        fontSize: compact ? '0.72rem' : '0.8rem',
        fontWeight: 700,
      }}
    >
      <Star size={compact ? 12 : 14} fill="#eab308" color="#ca8a04" />
      <span>{numAvg.toFixed(1)}</span>
      <span style={{ fontWeight: 500, color: '#a16207' }}>
        ({numCount} {numCount === 1 ? 'review' : 'reviews'})
      </span>
    </span>
  )
}

export function SellerReviewsList({ sellerId, initialAverage = 0, initialCount = 0 }) {
  const [data, setData] = useState({ average: initialAverage, count: initialCount, reviews: [] })
  const [loading, setLoading] = useState(Boolean(sellerId))

  useEffect(() => {
    if (!sellerId) return
    let mounted = true
    setLoading(true)
    qualityAPI
      .getSellerRatings(sellerId)
      .then((res) => {
        if (mounted && res.data) {
          setData({
            average: res.data.average || 0,
            count: res.data.count || 0,
            reviews: res.data.reviews || [],
          })
        }
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoading(false)
      })
    return () => {
      mounted = false
    }
  }, [sellerId])

  return (
    <div style={{ marginTop: 14 }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
        <span style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary, #0f172a)' }}>
          Buyer Ratings & Reviews
        </span>
        <SellerRatingBadge average={data.average} count={data.count} />
      </div>

      {loading ? (
        <div style={{ fontSize: '0.8rem', color: '#64748b', display: 'flex', alignItems: 'center', gap: 6 }}>
          <Loader2 size={14} className="sb-spin" /> Loading reviews...
        </div>
      ) : data.reviews.length === 0 ? (
        <p style={{ margin: 0, fontSize: '0.82rem', color: 'var(--text-muted, #64748b)' }}>
          No buyer reviews submitted yet for this seller.
        </p>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          {data.reviews.slice(0, 5).map((rev) => (
            <div
              key={rev._id}
              style={{
                background: 'var(--bg-secondary, #f8fafc)',
                border: '1px solid var(--border-light, #e2e8f0)',
                borderRadius: 10,
                padding: '10px 12px',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <span style={{ fontWeight: 700, fontSize: '0.82rem', color: '#0f172a' }}>{rev.buyerName}</span>
                  <span style={{ fontSize: '0.72rem', color: '#64748b' }}>• {rev.materialName}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  {[1, 2, 3, 4, 5].map((s) => (
                    <Star
                      key={s}
                      size={13}
                      fill={s <= rev.rating ? '#eab308' : 'none'}
                      color={s <= rev.rating ? '#ca8a04' : '#cbd5e1'}
                    />
                  ))}
                </div>
              </div>
              {rev.review && (
                <p style={{ margin: '6px 0 0', fontSize: '0.8rem', color: '#334155', lineHeight: 1.45 }}>
                  "{rev.review}"
                </p>
              )}
              {rev.createdAt && (
                <div style={{ marginTop: 4, fontSize: '0.7rem', color: '#94a3b8' }}>
                  {format(new Date(rev.createdAt), 'dd MMM yyyy')}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function BuyerRateSellerCard({ tx, isCompleted, onRated }) {
  const existing = tx?.sellerRating
  const alreadyRated = Boolean(existing?.reviewId || existing?.rating)

  const [rating, setRating] = useState(existing?.rating || 0)
  const [hoverRating, setHoverRating] = useState(0)
  const [review, setReview] = useState('')
  const [submitting, setSubmitting] = useState(false)

  if (!isCompleted) return null

  if (alreadyRated) {
    return (
      <div
        style={{
          marginTop: 14,
          background: '#fefce8',
          border: '1px solid #fde047',
          borderRadius: 12,
          padding: '14px 16px',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <CheckCircle2 size={18} color="#854d0e" />
            <strong style={{ fontSize: '0.9rem', color: '#713f12' }}>Your Seller Rating Submitted</strong>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 3 }}>
            {[1, 2, 3, 4, 5].map((s) => (
              <Star
                key={s}
                size={16}
                fill={s <= existing.rating ? '#eab308' : 'none'}
                color={s <= existing.rating ? '#ca8a04' : '#cbd5e1'}
              />
            ))}
            <span style={{ marginLeft: 6, fontWeight: 800, fontSize: '0.85rem', color: '#854d0e' }}>
              {existing.rating}/5
            </span>
          </div>
        </div>
        {existing.review && (
          <p style={{ margin: '8px 0 0', fontSize: '0.825rem', color: '#713f12' }}>
            "{existing.review}"
          </p>
        )}
      </div>
    )
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!rating || rating < 1 || rating > 5) {
      toast.error('Please select a star rating from 1 to 5.')
      return
    }
    setSubmitting(true)
    try {
      const res = await qualityAPI.rateSeller(tx._id, { rating, review: review.trim() })
      toast.success(res.data?.message || 'Seller rating submitted!')
      onRated?.(res.data)
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit rating.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      style={{
        marginTop: 14,
        background: '#ffffff',
        border: '1.5px solid #fde047',
        borderRadius: 12,
        padding: 16,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
        <MessageSquare size={18} color="#ca8a04" />
        <strong style={{ fontSize: '0.95rem', color: '#0f172a' }}>
          Rate Your Experience with {tx.seller?.businessName || tx.seller?.name || 'Seller'}
        </strong>
      </div>
      <p style={{ margin: '0 0 12px', fontSize: '0.82rem', color: '#64748b' }}>
        Your transaction is completed. Share a star rating (1–5) and optional feedback to help other B2B buyers.
      </p>

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
        {[1, 2, 3, 4, 5].map((star) => {
          const active = (hoverRating || rating) >= star
          return (
            <button
              key={star}
              type="button"
              aria-label={`Rate ${star} stars`}
              onClick={() => setRating(star)}
              onMouseEnter={() => setHoverRating(star)}
              onMouseLeave={() => setHoverRating(0)}
              style={{
                background: active ? '#fef9c3' : '#f8fafc',
                border: active ? '1.5px solid #eab308' : '1px solid #cbd5e1',
                borderRadius: 8,
                padding: '6px 10px',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
            >
              <Star size={18} fill={active ? '#eab308' : 'none'} color={active ? '#ca8a04' : '#94a3b8'} />
              <span style={{ fontSize: '0.78rem', fontWeight: 700, color: active ? '#854d0e' : '#64748b' }}>{star}</span>
            </button>
          )
        })}
      </div>

      <textarea
        rows={2}
        maxLength={1000}
        value={review}
        onChange={(e) => setReview(e.target.value)}
        placeholder="Optional review about scrap accuracy, loading coordination, and communication..."
        style={{
          width: '100%',
          padding: 10,
          borderRadius: 8,
          border: '1px solid #cbd5e1',
          fontSize: '0.84rem',
          marginBottom: 10,
          boxSizing: 'border-box',
        }}
      />

      <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
        <button
          type="submit"
          className="btn btn-primary btn-sm"
          disabled={submitting || !rating}
          style={{ background: '#ca8a04', borderColor: '#ca8a04', fontWeight: 700 }}
        >
          {submitting ? <Loader2 size={14} className="sb-spin" /> : <Star size={14} />}
          Submit Seller Rating
        </button>
      </div>
    </form>
  )
}
