import React, { useEffect, useState } from 'react'
import { adminAPI } from '../../services/api'
import { validatePositiveNumber } from '../../utils/validation'
import { Settings, Shield, Sliders, Save, CheckCircle2, AlertCircle, Percent, DollarSign, Database } from 'lucide-react'
import toast from 'react-hot-toast'

export default function AdminSettings({ setTitle }) {
  useEffect(() => setTitle('Platform Settings'), [setTitle])

  const [loading, setLoading] = useState(true)
  const [saving, setSaving]   = useState(false)
  const [errors, setErrors]   = useState({})
  const [form, setForm]       = useState({
    advancePercentage: 10,
    buyerCommission: 1,
    sellerCommission: 1,
    platformCommission: 2,
    minBidIncrement: 500,
    platformName: 'ScrapBid',
    maintenanceMode: false,
  })

  useEffect(() => {
    adminAPI.getSettings()
      .then(res => {
        if (res.data?.settings) {
          setForm(prev => ({
            ...prev,
            ...res.data.settings,
          }))
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  const validateSettings = (f = form) => {
    const nextErrors = {
      advancePercentage: validatePositiveNumber(f.advancePercentage, { required: true, min: 1, max: 100, label: 'Advance payment deposit (%)' }),
      buyerCommission: (f.buyerCommission === '' || isNaN(Number(f.buyerCommission)) || Number(f.buyerCommission) < 0 || Number(f.buyerCommission) > 25)
        ? 'Buyer platform fee must be between 0% and 25%'
        : '',
      sellerCommission: (f.sellerCommission === '' || isNaN(Number(f.sellerCommission)) || Number(f.sellerCommission) < 0 || Number(f.sellerCommission) > 25)
        ? 'Seller platform fee must be between 0% and 25%'
        : '',
      minBidIncrement: validatePositiveNumber(f.minBidIncrement, { required: true, min: 1, label: 'Default minimum bid increment' }),
    }
    return nextErrors
  }

  const handleSave = async (e) => {
    e.preventDefault()
    const nextErrors = validateSettings(form)
    const firstErr = Object.values(nextErrors).find(Boolean)
    if (firstErr) {
      setErrors(nextErrors)
      toast.error(firstErr)
      return
    }
    setErrors({})
    setSaving(true)
    try {
      await adminAPI.updateSettings(form)
      toast.success('Platform settings saved successfully')
    } catch (err) {
      if (err.response?.data?.errors) {
        setErrors(err.response.data.errors)
      }
      toast.error(err.response?.data?.message || 'Failed to save settings')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return <div className="skeleton" style={{ height: 380, borderRadius: 'var(--radius-lg)' }} />
  }

  return (
    <div style={{ maxWidth: 780 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <div>
          <h2>System &amp; Marketplace Settings</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', margin: '4px 0 0' }}>
            Configure commercial policies, auction bidding thresholds, and platform-wide defaults.
          </p>
        </div>
      </div>

      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 20 }} noValidate>
        {/* Card 1: Commercial & Financial Policies */}
        <div className="card" style={{ padding: 28 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18 }}>
            <div style={{ width: 40, height: 40, borderRadius: 10, background: 'var(--brand-primary)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Percent size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem' }}>B2B Financial Policies</h3>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Buyer advance escrow &amp; marketplace margin</span>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="grid-2" style={{ gap: 16 }}>
              <div className="form-group">
                <label className="form-label" style={{ fontWeight: 600 }}>
                  Advance Payment Deposit (%)
                  <span style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 400 }}>
                    Required deposit to confirm and lock a won auction lot
                  </span>
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    className={`form-input ${errors.advancePercentage ? 'form-input-error' : ''}`}
                    value={form.advancePercentage}
                    onChange={e => {
                      const val = e.target.value
                      setForm(f => ({ ...f, advancePercentage: val === '' ? '' : Number(val) }))
                      if (errors.advancePercentage) setErrors(prev => ({ ...prev, advancePercentage: '' }))
                    }}
                    aria-invalid={Boolean(errors.advancePercentage)}
                    required
                  />
                  <span style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontWeight: 600 }}>%</span>
                </div>
                {errors.advancePercentage && <div className="form-error">{errors.advancePercentage}</div>}
              </div>

              <div className="form-group">
                <label className="form-label" style={{ fontWeight: 600 }}>
                  Total Platform Commission (%)
                  <span style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 400 }}>
                    Combined total fee earned across both parties (1% + 1%)
                  </span>
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type="number"
                    min="0"
                    max="50"
                    className="form-input"
                    value={(Number(form.buyerCommission || 0) + Number(form.sellerCommission || 0)) || form.platformCommission || 2}
                    readOnly
                    style={{ background: '#f8fafc', color: '#166534', fontWeight: 700 }}
                  />
                  <span style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontWeight: 600 }}>%</span>
                </div>
              </div>
            </div>

            <div className="grid-2" style={{ gap: 16 }}>
              <div className="form-group">
                <label className="form-label" style={{ fontWeight: 600 }}>
                  Buyer Platform Fee (%)
                  <span style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 400 }}>
                    Added to winning auction total paid by buyer (1%)
                  </span>
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type="number"
                    min="0"
                    max="25"
                    step="0.5"
                    className={`form-input ${errors.buyerCommission ? 'form-input-error' : ''}`}
                    value={form.buyerCommission}
                    onChange={e => {
                      const raw = e.target.value
                      const val = raw === '' ? '' : Number(raw)
                      setForm(f => ({ ...f, buyerCommission: val, platformCommission: (Number(val) || 0) + Number(f.sellerCommission || 0) }))
                      if (errors.buyerCommission) setErrors(prev => ({ ...prev, buyerCommission: '' }))
                    }}
                    aria-invalid={Boolean(errors.buyerCommission)}
                    required
                  />
                  <span style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontWeight: 600 }}>%</span>
                </div>
                {errors.buyerCommission && <div className="form-error">{errors.buyerCommission}</div>}
              </div>

              <div className="form-group">
                <label className="form-label" style={{ fontWeight: 600 }}>
                  Seller Platform Fee (%)
                  <span style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 400 }}>
                    Deducted from gross payout credited to seller (1%)
                  </span>
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type="number"
                    min="0"
                    max="25"
                    step="0.5"
                    className={`form-input ${errors.sellerCommission ? 'form-input-error' : ''}`}
                    value={form.sellerCommission}
                    onChange={e => {
                      const raw = e.target.value
                      const val = raw === '' ? '' : Number(raw)
                      setForm(f => ({ ...f, sellerCommission: val, platformCommission: Number(f.buyerCommission || 0) + (Number(val) || 0) }))
                      if (errors.sellerCommission) setErrors(prev => ({ ...prev, sellerCommission: '' }))
                    }}
                    aria-invalid={Boolean(errors.sellerCommission)}
                    required
                  />
                  <span style={{ position: 'absolute', right: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontWeight: 600 }}>%</span>
                </div>
                {errors.sellerCommission && <div className="form-error">{errors.sellerCommission}</div>}
              </div>
            </div>

            <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 8, padding: '10px 14px', fontSize: '0.84rem', color: '#166534', display: 'flex', alignItems: 'center', gap: 8 }}>
              <CheckCircle2 size={16} />
              <span>
                <strong>Split Commission Active:</strong> Admin receives <strong>{form.buyerCommission}%</strong> from Buyer (surcharge on lot) + <strong>{form.sellerCommission}%</strong> from Seller (retained at payout) = <strong>{(Number(form.buyerCommission) || 0) + (Number(form.sellerCommission) || 0)}% Total Revenue</strong>.
              </span>
            </div>

            <div className="form-group">
              <label className="form-label" style={{ fontWeight: 600 }}>
                Default Minimum Bid Increment (₹)
                <span style={{ display: 'block', fontSize: '0.78rem', color: 'var(--text-muted)', fontWeight: 400 }}>
                  Standard minimum raise required for each consecutive auction bid
                </span>
              </label>
              <div style={{ position: 'relative' }}>
                <span style={{ position: 'absolute', left: 14, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)', fontWeight: 600 }}>₹</span>
                <input
                  type="number"
                  min="1"
                  step="50"
                  style={{ paddingLeft: 32 }}
                  className={`form-input ${errors.minBidIncrement ? 'form-input-error' : ''}`}
                  value={form.minBidIncrement}
                  onChange={e => {
                    const raw = e.target.value
                    setForm(f => ({ ...f, minBidIncrement: raw === '' ? '' : Number(raw) }))
                    if (errors.minBidIncrement) setErrors(prev => ({ ...prev, minBidIncrement: '' }))
                  }}
                  aria-invalid={Boolean(errors.minBidIncrement)}
                  required
                />
              </div>
              {errors.minBidIncrement && <div className="form-error">{errors.minBidIncrement}</div>}
            </div>
          </div>
        </div>

        {/* Card 2: Security & Platform Controls */}
        <div className="card" style={{ padding: 28 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 18 }}>
            <div style={{ width: 40, height: 40, borderRadius: 10, background: '#0284c7', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Shield size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem' }}>Security &amp; Verification Rules</h3>
              <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>Seller onboarding &amp; auction safety rules</span>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: '1px solid var(--border-light)' }}>
              <div>
                <strong style={{ fontSize: '0.92rem' }}>Mandatory Admin Seller Approval</strong>
                <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Sellers must be KYC verified by admin before listing materials or accessing seller features.
                </p>
              </div>
              <span className="badge badge-green">Enforced</span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0', borderBottom: '1px solid var(--border-light)' }}>
              <div>
                <strong style={{ fontSize: '0.92rem' }}>Automatic Auction Expiration Cron</strong>
                <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Auctions automatically close when end time is reached and determine highest bidder.
                </p>
              </div>
              <span className="badge badge-green">Active (Every 1m)</span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 0' }}>
              <div>
                <strong style={{ fontSize: '0.92rem' }}>Real-time Bid Streaming</strong>
                <p style={{ margin: '2px 0 0', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Broadcast bid increments live to all bidders via WebSockets.
                </p>
              </div>
              <span className="badge badge-green">Connected</span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12 }}>
          <button type="submit" className="btn btn-primary btn-lg" disabled={saving}>
            {saving ? <><div className="spinner" /> Saving...</> : <><Save size={16} /> Save Platform Settings</>}
          </button>
        </div>
      </form>
    </div>
  )
}
