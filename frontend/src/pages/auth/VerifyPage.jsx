import React, { useState, useEffect } from 'react'
import { useNavigate, Link, Navigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { businessAPI } from '../../services/api'
import {
  sanitizeMobileInput,
  sanitizePincodeInput,
  validateMobileNumber,
  validatePersonName,
  validateTextLength,
  validateGstin,
  validatePlaceName,
  validatePincode,
  collapseSpaces,
} from '../../utils/validation'
import {
  Upload, CheckCircle2, Clock, XCircle, AlertCircle,
  ArrowLeft, ShieldCheck, RefreshCw, LogOut, FileText,
  Building, Phone, MapPin, User, ChevronRight, Edit3
} from 'lucide-react'
import toast from 'react-hot-toast'
import './AuthPages.css'

export default function VerifyPage() {
  const { user, updateUser, refreshUser, logout } = useAuth()
  const navigate = useNavigate()

  const [loading, setLoading]           = useState(false)
  const [refreshing, setRefreshing]     = useState(false)
  const [isEditing, setIsEditing]       = useState(false)
  const [docFile, setDocFile]           = useState(null)
  const [existingDocUrl, setExistingDocUrl] = useState(null)
  const [errors, setErrors]             = useState({})
  const [form, setForm]                 = useState({
    businessName: user?.businessName || '',
    businessType: user?.businessType || '',
    authorizedPerson: user?.name || '',
    phone: sanitizeMobileInput(user?.phone || '').value,
    gstin: '',
    businessRegNo: '',
    address: '',
    city: '',
    state: '',
    pincode: '',
  })

  // Load existing profile if any
  useEffect(() => {
    if (!user) return
    businessAPI.getProfile()
      .then(r => {
        if (r.data?.profile) {
          const p = r.data.profile
          setForm(f => ({
            ...f,
            businessName: p.businessName || f.businessName || user.businessName || '',
            businessType: p.businessType || f.businessType || user.businessType || '',
            authorizedPerson: p.authorizedPerson || f.authorizedPerson || user.name || '',
            phone: sanitizeMobileInput(p.phone || f.phone || user.phone || '').value,
            gstin: (p.gstin || f.gstin || '').toUpperCase(),
            businessRegNo: p.businessRegNo || f.businessRegNo || '',
            address: p.address || f.address || '',
            city: p.city || f.city || '',
            state: p.state || f.state || '',
            pincode: sanitizePincodeInput(p.pincode || f.pincode || '').value,
          }))
          if (p.documentUrl) setExistingDocUrl(p.documentUrl)
        }
      })
      .catch(() => {})
  }, [user?._id])

  if (!user) {
    return <Navigate to="/auth/login" replace />
  }

  if (user.role === 'admin') {
    return <Navigate to="/admin/overview" replace />
  }

  const validateField = (name, value, currentForm = form) => {
    switch (name) {
      case 'authorizedPerson':
        return validatePersonName(value, { required: true, label: 'Authorized person name' })
      case 'phone':
        return validateMobileNumber(value, { required: true })
      case 'businessName':
        return validateTextLength(value, { required: true, min: 2, max: 120, label: 'Company / Business name' })
      case 'businessType':
        return value ? '' : 'Please select your business constitution'
      case 'gstin':
        return value ? validateGstin(value, { required: false }) : ''
      case 'businessRegNo': {
        const hasGstin = Boolean(currentForm.gstin?.trim())
        if (!hasGstin && !String(value || '').trim()) {
          return 'Provide either a 15-digit GSTIN or a Registration / MSME number'
        }
        return value ? validateTextLength(value, { required: false, min: 3, max: 40, label: 'Registration number' }) : ''
      }
      case 'address':
        return validateTextLength(value, { required: true, min: 5, max: 240, label: 'Registered business address' })
      case 'city':
        return validatePlaceName(value, { required: true, label: 'City' })
      case 'state':
        return validatePlaceName(value, { required: true, label: 'State' })
      case 'pincode':
        return validatePincode(value, { required: true })
      default:
        return ''
    }
  }

  const set = (k) => (e) => {
    let val = e.target.value
    let hintErr = ''
    if (k === 'phone') {
      const sanitized = sanitizeMobileInput(val)
      val = sanitized.value
      if (sanitized.hadInvalidChars) hintErr = 'Mobile number accepts digits only (0-9)'
      else if (sanitized.exceededLength) hintErr = 'Mobile number must be exactly 10 digits'
      else if (val.length >= 1 && !/^[6-9]/.test(val)) hintErr = 'Indian mobile number must start with 6, 7, 8, or 9'
      else if (val.length === 10) hintErr = validateField('phone', val)
    } else if (k === 'pincode') {
      const sanitized = sanitizePincodeInput(val)
      val = sanitized.value
      if (sanitized.hadInvalidChars) hintErr = 'PIN code accepts digits only'
      else if (val.startsWith('0') || val.length === 6) hintErr = validateField('pincode', val)
    } else if (k === 'gstin') {
      val = val.toUpperCase().replace(/\s+/g, '')
    }
    const nextForm = { ...form, [k]: val }
    setForm(nextForm)
    setErrors(prev => {
      const next = { ...prev }
      if (hintErr) {
        next[k] = hintErr
      } else if (prev[k]) {
        next[k] = validateField(k, val, nextForm)
      }
      if ((k === 'gstin' || k === 'businessRegNo') && (nextForm.gstin || nextForm.businessRegNo)) {
        next.gstin = nextForm.gstin ? validateField('gstin', nextForm.gstin, nextForm) : ''
        next.businessRegNo = validateField('businessRegNo', nextForm.businessRegNo, nextForm)
      }
      return next
    })
  }

  const handleBlur = (k) => () => {
    setErrors(prev => ({ ...prev, [k]: validateField(k, form[k], form) }))
  }

  const handleRefreshStatus = async () => {
    setRefreshing(true)
    try {
      const updated = await refreshUser()
      if (updated?.verificationStatus === 'approved') {
        toast.success('Congratulations! Your business verification has been approved by admin.')
      } else if (updated?.verificationStatus === 'rejected') {
        toast.error('Your verification was rejected by admin.')
      } else {
        toast(`Your ${user?.role === 'seller' ? 'seller' : 'buyer'} verification is still under review by admin. Please check back shortly.`, { icon: '⏳' })
      }
    } catch {
      toast.error('Failed to check verification status')
    } finally {
      setRefreshing(false)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    const nextErrors = {
      authorizedPerson: validateField('authorizedPerson', form.authorizedPerson, form),
      phone: validateField('phone', form.phone, form),
      businessName: validateField('businessName', form.businessName, form),
      businessType: validateField('businessType', form.businessType, form),
      gstin: validateField('gstin', form.gstin, form),
      businessRegNo: validateField('businessRegNo', form.businessRegNo, form),
      address: validateField('address', form.address, form),
      city: validateField('city', form.city, form),
      state: validateField('state', form.state, form),
      pincode: validateField('pincode', form.pincode, form),
      document: (!docFile && !existingDocUrl) ? 'Please upload a business registration document or GSTIN certificate' : '',
    }

    const firstErr = Object.values(nextErrors).find(Boolean)
    if (firstErr) {
      setErrors(nextErrors)
      toast.error(firstErr)
      return
    }

    setErrors({})
    setLoading(true)
    try {
      const cleanedForm = {
        ...form,
        authorizedPerson: collapseSpaces(form.authorizedPerson),
        businessName: collapseSpaces(form.businessName),
        gstin: form.gstin.trim().toUpperCase(),
        businessRegNo: collapseSpaces(form.businessRegNo),
        address: collapseSpaces(form.address),
        city: collapseSpaces(form.city),
        state: collapseSpaces(form.state),
      }
      const fd = new FormData()
      Object.entries(cleanedForm).forEach(([k, v]) => {
        if (v !== undefined && v !== null) fd.append(k, v)
      })
      if (docFile) {
        fd.append('document', docFile)
      }

      const res = await businessAPI.submitVerification(fd)
      if (res.data?.user) {
        updateUser(res.data.user)
      } else {
        updateUser({
          verificationSubmitted: true,
          verificationStatus: 'pending',
          businessName: cleanedForm.businessName,
          businessType: cleanedForm.businessType,
          phone: cleanedForm.phone,
        })
      }
      setIsEditing(false)
      toast.success('Business details & documents submitted! Awaiting admin approval.')
    } catch (err) {
      if (err.response?.data?.errors) {
        setErrors(prev => ({ ...prev, ...err.response.data.errors }))
      }
      toast.error(err.response?.data?.message || 'Submission failed. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  /* ═════════════════════════════════════════════════════════════════════════
     STATE 1: APPROVED
     ═════════════════════════════════════════════════════════════════════════ */
  if (user.verificationStatus === 'approved') {
    return (
      <div className="auth-page verify-page">
        <div className="auth-left">
          <div className="auth-left-glow-1" aria-hidden="true" />
          <div className="auth-left-glow-2" aria-hidden="true" />

          <Link to="/" className="auth-back-link">
            <ArrowLeft size={15} /> Back to Home
          </Link>

          <div className="auth-brand">
            <div className="auth-logo-badge">
              <span className="auth-logo-symbol">SB</span>
            </div>
            <div>
              <div className="logo-name">ScrapBid</div>
              <div className="logo-tagline">Verified B2B Marketplace</div>
            </div>
          </div>
          <div className="auth-hero-text">
            <h2>Welcome to ScrapBid B2B Network!</h2>
            <p>Your business credentials have been officially verified and approved. You now have complete access to start trading.</p>
          </div>
          <div className="verify-steps">
            <div className="verify-step done"><CheckCircle2 size={16} /> Account created</div>
            <div className="verify-step done"><CheckCircle2 size={16} /> Business details submitted</div>
            <div className="verify-step done"><CheckCircle2 size={16} /> Admin KYC approval granted</div>
            <div className="verify-step done active"><CheckCircle2 size={16} /> Marketplace unlocked</div>
          </div>
        </div>

        <div className="auth-right">
          <div className="auth-card" style={{ maxWidth: 560 }}>
            <Link to="/" className="auth-mobile-back">
              <ArrowLeft size={14} /> Back to Home
            </Link>
            <div className="verify-status-card">
              <div className="verify-status-badge approved">
                <CheckCircle2 size={14} /> KYC Verified &amp; Approved
              </div>
              <CheckCircle2 size={56} style={{ color: '#1B6B3A', margin: '0 auto 16px' }} />
              <h2 className="auth-title">Business Verified!</h2>
              <p className="auth-subtitle">
                Your business has been approved by ScrapBid Admin. Your dashboard is now fully unlocked.
              </p>

              <div className="verify-summary-box">
                <div className="verify-summary-row">
                  <span className="verify-summary-label">Company Name</span>
                  <span className="verify-summary-val">{user.businessName || form.businessName || 'Verified Enterprise'}</span>
                </div>
                <div className="verify-summary-row">
                  <span className="verify-summary-label">Account Role</span>
                  <span className="verify-summary-val" style={{ textTransform: 'capitalize' }}>{user.role}</span>
                </div>
                <div className="verify-summary-row">
                  <span className="verify-summary-label">Contact Email</span>
                  <span className="verify-summary-val">{user.email}</span>
                </div>
                {user.phone && (
                  <div className="verify-summary-row">
                    <span className="verify-summary-label">Phone</span>
                    <span className="verify-summary-val">{user.phone}</span>
                  </div>
                )}
                <div className="verify-summary-row">
                  <span className="verify-summary-label">Verification Status</span>
                  <span className="verify-summary-val" style={{ color: '#1B6B3A' }}>Approved &amp; Active</span>
                </div>
              </div>

              <div className="verify-actions-row">
                <button
                  type="button"
                  className="btn btn-primary w-full btn-lg"
                  onClick={() => navigate(`/${user.role}/overview`)}
                >
                  Enter {user.role === 'seller' ? 'Seller' : 'Buyer'} Dashboard <ChevronRight size={18} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  /* ═════════════════════════════════════════════════════════════════════════
     STATE 2: PENDING REVIEW (and not editing)
     ═════════════════════════════════════════════════════════════════════════ */
  if (user.verificationStatus === 'pending' && user.verificationSubmitted && !isEditing) {
    return (
      <div className="auth-page verify-page">
        <div className="auth-left">
          <div className="auth-left-glow-1" aria-hidden="true" />
          <div className="auth-left-glow-2" aria-hidden="true" />

          <Link to="/" className="auth-back-link">
            <ArrowLeft size={15} /> Back to Home
          </Link>

          <div className="auth-brand">
            <div className="auth-logo-badge">
              <span className="auth-logo-symbol">SB</span>
            </div>
            <div>
              <div className="logo-name">ScrapBid</div>
              <div className="logo-tagline">B2B Scrap Marketplace</div>
            </div>
          </div>

          <div className="auth-hero-text">
            <h2>Verification Under Review</h2>
            <p>Every seller and buyer on ScrapBid is authenticated to maintain enterprise-grade security and zero-fraud scrap liquidation.</p>
          </div>

          <div className="verify-steps">
            <div className="verify-step done"><CheckCircle2 size={16} /> Account created</div>
            <div className="verify-step done"><CheckCircle2 size={16} /> Business details submitted</div>
            <div className="verify-step active"><Clock size={16} /> Awaiting Admin Approval (24–48h)</div>
            <div className="verify-step"><ShieldCheck size={16} /> Access marketplace dashboard</div>
          </div>
        </div>

        <div className="auth-right">
          <div className="auth-card" style={{ maxWidth: 560 }}>
            <Link to="/" className="auth-mobile-back">
              <ArrowLeft size={14} /> Back to Home
            </Link>
            <div className="verify-status-card">
              <div className="verify-status-badge pending">
                <Clock size={14} /> Awaiting Admin Approval
              </div>

              <Clock size={56} style={{ color: 'var(--amber-500, #f59e0b)', margin: '0 auto 14px' }} />
              <h2 className="auth-title">Verification Under Review</h2>
              <p className="auth-subtitle" style={{ maxWidth: 460, margin: '0 auto 20px' }}>
                Your business details and registration documents have been submitted to ScrapBid Admin.
                Our compliance team is verifying your application.
                Once approved, you will have complete access to the {user.role === 'seller' ? 'seller dashboard' : 'buyer portal'}.
              </p>

              <div className="verify-summary-box">
                <div className="verify-summary-row">
                  <span className="verify-summary-label">Business Name</span>
                  <span className="verify-summary-val">{form.businessName || user.businessName || '—'}</span>
                </div>
                <div className="verify-summary-row">
                  <span className="verify-summary-label">Business Type</span>
                  <span className="verify-summary-val" style={{ textTransform: 'capitalize' }}>{form.businessType || user.businessType || '—'}</span>
                </div>
                <div className="verify-summary-row">
                  <span className="verify-summary-label">Authorized Person</span>
                  <span className="verify-summary-val">{form.authorizedPerson || user.name || '—'}</span>
                </div>
                <div className="verify-summary-row">
                  <span className="verify-summary-label">Contact Phone</span>
                  <span className="verify-summary-val">{form.phone || user.phone || '—'}</span>
                </div>
                {(form.city || form.state) && (
                  <div className="verify-summary-row">
                    <span className="verify-summary-label">Location</span>
                    <span className="verify-summary-val">{[form.city, form.state].filter(Boolean).join(', ')}</span>
                  </div>
                )}
                <div className="verify-summary-row">
                  <span className="verify-summary-label">KYC Document</span>
                  <span className="verify-summary-val" style={{ color: '#059669' }}>
                    <CheckCircle2 size={13} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} />
                    Submitted &amp; In Queue
                  </span>
                </div>
              </div>

              <div className="verify-actions-row">
                <button
                  type="button"
                  className="btn btn-primary w-full"
                  onClick={handleRefreshStatus}
                  disabled={refreshing}
                >
                  {refreshing ? <><div className="spinner" /> Checking Status...</> : <><RefreshCw size={15} /> Check Approval Status</>}
                </button>

                <button
                  type="button"
                  className="btn btn-secondary w-full"
                  onClick={() => setIsEditing(true)}
                >
                  <Edit3 size={15} /> Update Submitted Details
                </button>

                <button
                  type="button"
                  className="btn btn-ghost w-full"
                  onClick={() => { logout(); navigate('/') }}
                >
                  <LogOut size={15} /> Sign Out
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  /* ═════════════════════════════════════════════════════════════════════════
     STATE 3: REJECTED (and not editing)
     ═════════════════════════════════════════════════════════════════════════ */
  if (user.verificationStatus === 'rejected' && !isEditing) {
    return (
      <div className="auth-page verify-page">
        <div className="auth-left">
          <div className="auth-left-glow-1" aria-hidden="true" />
          <div className="auth-left-glow-2" aria-hidden="true" />

          <Link to="/" className="auth-back-link">
            <ArrowLeft size={15} /> Back to Home
          </Link>

          <div className="auth-brand">
            <div className="auth-logo-badge">
              <span className="auth-logo-symbol">SB</span>
            </div>
            <div>
              <div className="logo-name">ScrapBid</div>
              <div className="logo-tagline">B2B Scrap Marketplace</div>
            </div>
          </div>
          <div className="auth-hero-text">
            <h2>Action Required for Verification</h2>
            <p>Our compliance team reviewed your submission but requires updated documentation or details.</p>
          </div>
        </div>

        <div className="auth-right">
          <div className="auth-card" style={{ maxWidth: 560 }}>
            <Link to="/" className="auth-mobile-back">
              <ArrowLeft size={14} /> Back to Home
            </Link>
            <div className="verify-status-card">
              <div className="verify-status-badge rejected">
                <XCircle size={14} /> Verification Needs Correction
              </div>
              <XCircle size={56} style={{ color: '#ef4444', margin: '0 auto 16px' }} />
              <h2 className="auth-title">Application Needs Attention</h2>
              <p className="auth-subtitle">
                Your business verification could not be approved due to the following reason:
              </p>

              <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 12, padding: '16px 20px', color: '#991b1b', textAlign: 'left', marginBottom: 20 }}>
                <strong>Reason from Admin:</strong>
                <p style={{ marginTop: 6, fontSize: '0.9rem', color: '#7f1d1d' }}>
                  {user.rejectionReason || 'Uploaded document is unreadable or does not match company details. Please upload a clear official registration certificate.'}
                </p>
              </div>

              <div className="verify-actions-row">
                <button
                  type="button"
                  className="btn btn-primary w-full btn-lg"
                  onClick={() => setIsEditing(true)}
                >
                  <Edit3 size={15} /> Update Details &amp; Re-upload Document
                </button>
                <button
                  type="button"
                  className="btn btn-ghost w-full"
                  onClick={() => { logout(); navigate('/') }}
                >
                  <LogOut size={15} /> Sign Out
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  /* ═════════════════════════════════════════════════════════════════════════
     STATE 4: SIGNUP INFORMATION & VERIFICATION FORM
     (Shown for new Google users, unverified accounts, or when editing)
     ═════════════════════════════════════════════════════════════════════════ */
  return (
    <div className="auth-page verify-page">
      {/* ── LEFT PANEL: Branded Info ── */}
      <div className="auth-left">
        <div className="auth-left-glow-1" aria-hidden="true" />
        <div className="auth-left-glow-2" aria-hidden="true" />

        <Link to="/" className="auth-back-link">
          <ArrowLeft size={15} /> Back to Home
        </Link>

        <div className="auth-brand">
          <div className="auth-logo-badge">
            <span className="auth-logo-symbol">SB</span>
          </div>
          <div>
            <div className="logo-name">ScrapBid</div>
            <div className="logo-tagline">{user.role === 'seller' ? 'Seller Liquidation Portal' : 'Buyer Bidding Portal'}</div>
          </div>
        </div>

        <div className="auth-hero-text">
          <div className="auth-hero-tag">
            <ShieldCheck size={14} /> Mandatory Business KYC
          </div>
          <h2>Complete your business details to activate your {user.role === 'seller' ? 'seller' : 'buyer'} account.</h2>
          <p>
            To prevent fraud and maintain a verified B2B trading network, all {user.role === 'seller' ? 'sellers' : 'buyers'} must submit valid business details.
            Once verified and approved by admin, you will receive full access to the {user.role === 'seller' ? 'seller dashboard' : 'buyer portal'}.
          </p>
        </div>

        <div className="auth-features">
          <div className="auth-feature">
            <CheckCircle2 size={18} />
            <span><b>Admin Verified Trading</b> — High-trust industrial auctions</span>
          </div>
          <div className="auth-feature">
            <CheckCircle2 size={18} />
            <span><b>Quick 24–48h Turnaround</b> — Dedicated compliance review</span>
          </div>
          <div className="auth-feature">
            <CheckCircle2 size={18} />
            <span><b>Zero Brokerage Fees</b> — Direct buyer-seller liquidation</span>
          </div>
        </div>

        <div className="verify-steps">
          <div className="verify-step done"><CheckCircle2 size={16} /> Signed in with {user.authProvider === 'google' ? 'Google' : 'Email'}</div>
          <div className="verify-step active"><AlertCircle size={16} /> Enter Business Information</div>
          <div className="verify-step"><Clock size={16} /> Admin Approval</div>
          <div className="verify-step"><CheckCircle2 size={16} /> Unlock Dashboard</div>
        </div>
      </div>

      {/* ── RIGHT PANEL: Registration Information Form ── */}
      <div className="auth-right">
        <div className="auth-card" style={{ maxWidth: 640 }}>
          <Link to="/" className="auth-mobile-back">
            <ArrowLeft size={14} /> Back to Home
          </Link>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
            <h2 className="auth-title">
              {user.role === 'seller' ? 'Seller Business Information' : 'Buyer Business Registration'}
            </h2>
            <span className="badge badge-amber" style={{ padding: '4px 10px', fontSize: '0.75rem', fontWeight: 700 }}>
              {user.role?.toUpperCase()}
            </span>
          </div>

          <p className="auth-subtitle">
            Welcome, <strong>{user.name}</strong> ({user.email})! Please fill in your enterprise details and upload a verification document to submit for admin approval.
          </p>

          <form onSubmit={handleSubmit} className="auth-form" noValidate>
            {/* Row 1: Full Name & Phone Number */}
            <div className="form-row-2">
              <div className="form-group">
                <label className="form-label">Authorized Person / Full Name *</label>
                <input
                  className={`form-input ${errors.authorizedPerson ? 'form-input-error' : ''}`}
                  placeholder="e.g. Ramesh Kumar"
                  value={form.authorizedPerson}
                  onChange={set('authorizedPerson')}
                  onBlur={handleBlur('authorizedPerson')}
                  aria-invalid={Boolean(errors.authorizedPerson)}
                  required
                />
                {errors.authorizedPerson && <div className="form-error">{errors.authorizedPerson}</div>}
              </div>

              <div className="form-group">
                <label className="form-label">Contact Phone Number *</label>
                <div className="phone-input-wrap">
                  <div className="phone-prefix">
                    <span className="flag-icon">🇮🇳</span>
                    <span>+91</span>
                  </div>
                  <input
                    type="tel"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    className={`form-input phone-input ${errors.phone ? 'form-input-error' : ''}`}
                    placeholder="9876543210"
                    value={form.phone}
                    onChange={set('phone')}
                    onBlur={handleBlur('phone')}
                    maxLength={10}
                    aria-invalid={Boolean(errors.phone)}
                    required
                  />
                </div>
                {errors.phone && <div className="form-error">{errors.phone}</div>}
              </div>
            </div>

            {/* Row 2: Business Name & Business Type */}
            <div className="form-row-2">
              <div className="form-group">
                <label className="form-label">Company / Business Name *</label>
                <input
                  className={`form-input ${errors.businessName ? 'form-input-error' : ''}`}
                  placeholder="e.g. Metro Recyclers Pvt Ltd"
                  value={form.businessName}
                  onChange={set('businessName')}
                  onBlur={handleBlur('businessName')}
                  aria-invalid={Boolean(errors.businessName)}
                  required
                />
                {errors.businessName && <div className="form-error">{errors.businessName}</div>}
              </div>

              <div className="form-group">
                <label className="form-label">Business Constitution *</label>
                <select
                  className={`form-input ${errors.businessType ? 'form-input-error' : ''}`}
                  value={form.businessType}
                  onChange={set('businessType')}
                  onBlur={handleBlur('businessType')}
                  aria-invalid={Boolean(errors.businessType)}
                  required
                >
                  <option value="">Select Constitution</option>
                  <option value="proprietorship">Proprietorship</option>
                  <option value="partnership">Partnership</option>
                  <option value="private_limited">Private Limited</option>
                  <option value="public_limited">Public Limited</option>
                  <option value="llp">LLP (Limited Liability Partnership)</option>
                  <option value="manufacturer">Industrial Manufacturer / Generator</option>
                  <option value="scrap_dealer">Scrap Dealer / Aggregator</option>
                  <option value="recycler">Authorized Recycler / Smelter</option>
                  <option value="other">Other Commercial Entity</option>
                </select>
                {errors.businessType && <div className="form-error">{errors.businessType}</div>}
              </div>
            </div>

            {/* Row 3: GSTIN & Registration Number */}
            <div className="form-row-2">
              <div className="form-group">
                <label className="form-label">
                  GSTIN <span className="form-hint" style={{ display: 'inline' }}>(15-Digit)</span>
                </label>
                <input
                  className={`form-input ${errors.gstin ? 'form-input-error' : ''}`}
                  placeholder="e.g. 29ABCDE1234F1Z5"
                  value={form.gstin}
                  onChange={set('gstin')}
                  onBlur={handleBlur('gstin')}
                  aria-invalid={Boolean(errors.gstin)}
                />
                {errors.gstin && <div className="form-error">{errors.gstin}</div>}
              </div>

              <div className="form-group">
                <label className="form-label">
                  Reg. / MSME / Trade No. <span className="form-hint" style={{ display: 'inline' }}>(if no GSTIN)</span>
                </label>
                <input
                  className={`form-input ${errors.businessRegNo ? 'form-input-error' : ''}`}
                  placeholder="e.g. UDYAM-KR-03-001234"
                  value={form.businessRegNo}
                  onChange={set('businessRegNo')}
                  onBlur={handleBlur('businessRegNo')}
                  aria-invalid={Boolean(errors.businessRegNo)}
                />
                {errors.businessRegNo && <div className="form-error">{errors.businessRegNo}</div>}
              </div>
            </div>

            {/* Row 4: Business Address */}
            <div className="form-group">
              <label className="form-label">Registered Business Address *</label>
              <input
                className={`form-input ${errors.address ? 'form-input-error' : ''}`}
                placeholder="Plot/Survey No., Industrial Area, Street"
                value={form.address}
                onChange={set('address')}
                onBlur={handleBlur('address')}
                aria-invalid={Boolean(errors.address)}
                required
              />
              {errors.address && <div className="form-error">{errors.address}</div>}
            </div>

            {/* Row 5: City, State, Pincode */}
            <div className="form-row-2" style={{ gridTemplateColumns: 'minmax(0, 1.2fr) minmax(0, 1.2fr) minmax(0, 1fr)' }}>
              <div className="form-group">
                <label className="form-label">City *</label>
                <input
                  className={`form-input ${errors.city ? 'form-input-error' : ''}`}
                  placeholder="e.g. Dharwad / Bengaluru"
                  value={form.city}
                  onChange={set('city')}
                  onBlur={handleBlur('city')}
                  aria-invalid={Boolean(errors.city)}
                  required
                />
                {errors.city && <div className="form-error">{errors.city}</div>}
              </div>

              <div className="form-group">
                <label className="form-label">State *</label>
                <input
                  className={`form-input ${errors.state ? 'form-input-error' : ''}`}
                  placeholder="e.g. Karnataka"
                  value={form.state}
                  onChange={set('state')}
                  onBlur={handleBlur('state')}
                  aria-invalid={Boolean(errors.state)}
                  required
                />
                {errors.state && <div className="form-error">{errors.state}</div>}
              </div>

              <div className="form-group">
                <label className="form-label">Pincode *</label>
                <input
                  type="tel"
                  inputMode="numeric"
                  autoComplete="postal-code"
                  className={`form-input ${errors.pincode ? 'form-input-error' : ''}`}
                  placeholder="6 digits"
                  value={form.pincode}
                  onChange={set('pincode')}
                  onBlur={handleBlur('pincode')}
                  maxLength={6}
                  aria-invalid={Boolean(errors.pincode)}
                  required
                />
                {errors.pincode && <div className="form-error">{errors.pincode}</div>}
              </div>
            </div>

            {/* Row 6: Document Upload */}
            <div className="form-group">
              <label className="form-label">
                Upload Business Document / Certificate *
                <span className="form-hint" style={{ display: 'inline', marginLeft: 6 }}>
                  (GST certificate, MSME Udyam, Trade License, or Company PAN)
                </span>
              </label>

              <div
                className={`file-drop-zone ${docFile || existingDocUrl ? 'has-file' : ''}`}
                onClick={() => document.getElementById('docInput').click()}
              >
                {docFile ? (
                  <div className="file-selected">
                    <CheckCircle2 size={22} style={{ color: '#059669' }} />
                    <div>
                      <div style={{ fontWeight: 600 }}>{docFile.name}</div>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        {(docFile.size / 1024 / 1024).toFixed(2)} MB · Ready to upload
                      </span>
                    </div>
                  </div>
                ) : existingDocUrl ? (
                  <div className="file-selected">
                    <CheckCircle2 size={22} style={{ color: '#059669' }} />
                    <div>
                      <div style={{ fontWeight: 600 }}>Document already on file</div>
                      <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                        Click to upload a new document to replace it
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="file-placeholder">
                    <Upload size={28} />
                    <p style={{ fontWeight: 600, margin: '4px 0' }}>Click or drag file here to upload KYC document</p>
                    <span>Accepted formats: PDF, JPG, PNG (Max 5MB)</span>
                  </div>
                )}
                <input
                  id="docInput"
                  type="file"
                  hidden
                  accept=".pdf,.jpg,.jpeg,.png"
                  onChange={e => {
                    const file = e.target.files?.[0]
                    if (!file) return
                    if (file.size > 5 * 1024 * 1024) {
                      setErrors(prev => ({ ...prev, document: 'Document size must not exceed 5 MB' }))
                      toast.error('Document size must not exceed 5 MB')
                      return
                    }
                    setDocFile(file)
                    setErrors(prev => ({ ...prev, document: '' }))
                  }}
                />
              </div>
              {errors.document && <div className="form-error">{errors.document}</div>}
            </div>

            {/* Submit button */}
            <button
              type="submit"
              className="btn btn-primary w-full btn-lg"
              disabled={loading}
              style={{ marginTop: 12 }}
            >
              {loading ? (
                <>
                  <div className="spinner" />
                  <span>Submitting to Admin for Verification...</span>
                </>
              ) : (
                <>
                  <ShieldCheck size={18} />
                  <span>Submit for Admin Approval</span>
                </>
              )}
            </button>

            {isEditing && (
              <button
                type="button"
                className="btn btn-ghost w-full"
                onClick={() => setIsEditing(false)}
              >
                Cancel and return to status overview
              </button>
            )}

            <div style={{ textAlign: 'center', marginTop: 14 }}>
              <button
                type="button"
                className="btn-link"
                style={{ fontSize: '0.85rem', color: 'var(--text-muted)', background: 'none', border: 'none', cursor: 'pointer' }}
                onClick={() => { logout(); navigate('/') }}
              >
                Sign out of {user.email}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}
