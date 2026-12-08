import React, { useEffect, useState } from 'react'
import { useAuth } from '../../context/AuthContext'
import { businessAPI } from '../../services/api'
import { CheckCircle2, Clock, XCircle, AlertCircle } from 'lucide-react'
import {
  collapseSpaces,
  sanitizePincodeInput,
  validatePincode,
  validatePlaceName,
  validateTextLength,
} from '../../utils/validation'
import toast from 'react-hot-toast'

export default function BuyerProfile({ setTitle }) {
  useEffect(() => setTitle('My Business Profile'), [])
  const { user, updateUser } = useAuth()
  const [profile, setProfile]   = useState(null)
  const [loading, setLoading]   = useState(true)
  const [editing, setEditing]   = useState(false)
  const [form, setForm]         = useState({})
  const [errors, setErrors]     = useState({})
  const [saving, setSaving]     = useState(false)

  useEffect(() => {
    businessAPI.getProfile()
      .then(r => { setProfile(r.data.profile); setForm(r.data.profile || {}) })
      .catch(() => setProfile(null))
      .finally(() => setLoading(false))
  }, [])

  const handleSave = async () => {
    const errs = {}
    const bizErr = validateTextLength(form.businessName, { required: true, min: 2, max: 120, label: 'Business name' })
    if (bizErr) errs.businessName = bizErr
    if (form.businessType) {
      const typeErr = validateTextLength(form.businessType, { required: false, min: 2, max: 60, label: 'Business type' })
      if (typeErr) errs.businessType = typeErr
    }
    if (form.city) {
      const cityErr = validatePlaceName(form.city, { required: false, label: 'City' })
      if (cityErr) errs.city = cityErr
    }
    if (form.state) {
      const stateErr = validatePlaceName(form.state, { required: false, label: 'State' })
      if (stateErr) errs.state = stateErr
    }
    if (form.pincode) {
      const pinErr = validatePincode(form.pincode, { required: false })
      if (pinErr) errs.pincode = pinErr
    }
    setErrors(errs)
    if (Object.keys(errs).length > 0) {
      toast.error(Object.values(errs)[0])
      return
    }

    setSaving(true)
    try {
      const payload = {
        ...form,
        businessName: collapseSpaces(form.businessName),
        businessType: collapseSpaces(form.businessType),
        address: collapseSpaces(form.address),
        city: collapseSpaces(form.city),
        state: collapseSpaces(form.state),
        pincode: form.pincode ? String(form.pincode).trim() : '',
      }
      const res = await businessAPI.updateProfile(payload)
      const saved = res.data?.profile || payload
      setProfile(saved)
      setForm(saved)
      setEditing(false)
      // Sync the auth context so navbar/topbar reflects updated name
      if (saved.businessName) updateUser({ businessName: saved.businessName })
      toast.success('Profile updated')
    } catch (err) {
      if (err.response?.data?.errors) setErrors(err.response.data.errors)
      toast.error(err.response?.data?.message || 'Failed to update profile')
    } finally { setSaving(false) }
  }

  const VerifBadge = () => {
    if (user?.verificationStatus === 'approved') return <span className="badge badge-green"><CheckCircle2 size={13} /> Verified</span>
    if (user?.verificationStatus === 'rejected') return <span className="badge badge-red"><XCircle size={13} /> Rejected</span>
    if (user?.verificationStatus === 'pending')  return <span className="badge badge-amber"><Clock size={13} /> Pending Verification</span>
    return <span className="badge badge-gray"><Clock size={13} /> Not Submitted</span>
  }

  if (loading) return <div className="skeleton" style={{ height: 400, borderRadius: 'var(--radius-lg)' }} />

  return (
    <div style={{ maxWidth: 720 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <h2>My Business Profile</h2>
        <VerifBadge />
      </div>

      <div className="card" style={{ padding: 28, display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ width: 64, height: 64, borderRadius: '50%', background: 'var(--brand-primary)', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.5rem', fontWeight: 800 }}>
            {user?.name?.charAt(0) || 'U'}
          </div>
          <div>
            <h3>{user?.name}</h3>
            <p style={{ color: 'var(--text-muted)', fontSize: '0.875rem' }}>{user?.email}</p>
          </div>
        </div>

        <div className="divider" />

        {editing ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div className="grid-2" style={{ gap: 12 }}>
              <div className="form-group">
                <label className="form-label">Business Name *</label>
                <input
                  className={`form-input ${errors.businessName ? 'form-input-error' : ''}`}
                  value={form.businessName || ''}
                  onChange={e => { setForm(f => ({ ...f, businessName: e.target.value })); setErrors(er => ({ ...er, businessName: '' })) }}
                />
                {errors.businessName && <span className="form-error" role="alert"><AlertCircle size={12} /> {errors.businessName}</span>}
              </div>
              <div className="form-group">
                <label className="form-label">Business Type</label>
                <input
                  className={`form-input ${errors.businessType ? 'form-input-error' : ''}`}
                  value={form.businessType || ''}
                  onChange={e => { setForm(f => ({ ...f, businessType: e.target.value })); setErrors(er => ({ ...er, businessType: '' })) }}
                />
                {errors.businessType && <span className="form-error" role="alert"><AlertCircle size={12} /> {errors.businessType}</span>}
              </div>
            </div>
            <div className="form-group">
              <label className="form-label">Address</label>
              <input className="form-input" value={form.address || ''} onChange={e => setForm(f => ({ ...f, address: e.target.value }))} />
            </div>
            <div className="grid-3" style={{ gap: 12 }}>
              <div className="form-group">
                <label className="form-label">City</label>
                <input
                  className={`form-input ${errors.city ? 'form-input-error' : ''}`}
                  value={form.city || ''}
                  onChange={e => { setForm(f => ({ ...f, city: e.target.value })); setErrors(er => ({ ...er, city: '' })) }}
                />
                {errors.city && <span className="form-error" role="alert"><AlertCircle size={12} /> {errors.city}</span>}
              </div>
              <div className="form-group">
                <label className="form-label">State</label>
                <input
                  className={`form-input ${errors.state ? 'form-input-error' : ''}`}
                  value={form.state || ''}
                  onChange={e => { setForm(f => ({ ...f, state: e.target.value })); setErrors(er => ({ ...er, state: '' })) }}
                />
                {errors.state && <span className="form-error" role="alert"><AlertCircle size={12} /> {errors.state}</span>}
              </div>
              <div className="form-group">
                <label className="form-label">PIN Code</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={6}
                  className={`form-input ${errors.pincode ? 'form-input-error' : ''}`}
                  placeholder="6 digits"
                  value={form.pincode || ''}
                  onChange={e => {
                    const { value, hadInvalidChars } = sanitizePincodeInput(e.target.value)
                    setForm(f => ({ ...f, pincode: value }))
                    setErrors(er => ({ ...er, pincode: hadInvalidChars ? 'Only digits are allowed in PIN code.' : (value.length === 6 ? validatePincode(value, { required: false }) : '') }))
                  }}
                />
                {errors.pincode && <span className="form-error" role="alert"><AlertCircle size={12} /> {errors.pincode}</span>}
              </div>
            </div>
            <div style={{ display: 'flex', gap: 10 }}>
              <button className="btn btn-primary" onClick={handleSave} disabled={saving}>{saving ? 'Saving...' : 'Save Changes'}</button>
              <button className="btn btn-ghost" onClick={() => { setEditing(false); setErrors({}) }}>Cancel</button>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {[
              { label: 'Business Name', value: profile?.businessName },
              { label: 'Business Type', value: profile?.businessType },
              { label: 'Address',       value: profile?.address },
              { label: 'City',          value: profile?.city },
              { label: 'State',         value: profile?.state },
              { label: 'Phone',         value: user?.phone },
            ].map(f => (
              <div key={f.label} style={{ display: 'flex', gap: 16 }}>
                <span style={{ width: 140, fontSize: '0.85rem', color: 'var(--text-muted)', flexShrink: 0 }}>{f.label}</span>
                <span style={{ fontSize: '0.9rem', fontWeight: 500 }}>{f.value || '—'}</span>
              </div>
            ))}
            <button className="btn btn-secondary btn-sm" style={{ alignSelf: 'flex-start', marginTop: 8 }} onClick={() => setEditing(true)}>
              Edit Profile
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
