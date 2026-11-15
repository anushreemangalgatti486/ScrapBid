import React, { useState, useEffect } from 'react'
import { useNavigate, Link, Navigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { businessAPI } from '../../services/api'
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
  const [form, setForm]                 = useState({
    businessName: user?.businessName || '',
    businessType: user?.businessType || '',
    authorizedPerson: user?.name || '',
    phone: user?.phone || '',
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
            phone: p.phone || f.phone || user.phone || '',
            gstin: p.gstin || f.gstin || '',
            businessRegNo: p.businessRegNo || f.businessRegNo || '',
            address: p.address || f.address || '',
            city: p.city || f.city || '',
            state: p.state || f.state || '',
            pincode: p.pincode || f.pincode || '',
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

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }))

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
    if (!docFile && !existingDocUrl) {
      toast.error('Please upload a business registration document or GSTIN certificate')
      return
    }
    if (!form.gstin && !form.businessRegNo) {
      toast.error('Please provide GSTIN or a business registration number')
      return
    }
    if (!form.phone.trim()) {
      toast.error('Please provide a valid contact phone number')
      return
    }
    if (!form.businessName.trim()) {
      toast.error('Please enter your business or company name')
      return
    }

    setLoading(true)
    try {
      const fd = new FormData()
      Object.entries(form).forEach(([k, v]) => {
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
          businessName: form.businessName,
          businessType: form.businessType,
          phone: form.phone,
        })
      }
      setIsEditing(false)
      toast.success('Business details & documents submitted! Awaiting admin approval.')
    } catch (err) {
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

          <form onSubmit={handleSubmit} className="auth-form">
            {/* Row 1: Full Name & Phone Number */}
            <div className="form-row-2">
              <div className="form-group">
                <label className="form-label">Authorized Person / Full Name *</label>
                <input
                  className="form-input"
                  placeholder="e.g. Ramesh Kumar"
                  value={form.authorizedPerson}
                  onChange={set('authorizedPerson')}
                  required
                />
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
                    className="form-input phone-input"
                    placeholder="98765 43210"
                    value={form.phone}
                    onChange={set('phone')}
                    maxLength={14}
                    required
                  />
                </div>
              </div>
            </div>

            {/* Row 2: Business Name & Business Type */}
            <div className="form-row-2">
              <div className="form-group">
                <label className="form-label">Company / Business Name *</label>
                <input
                  className="form-input"
                  placeholder="e.g. Metro Recyclers Pvt Ltd"
                  value={form.businessName}
                  onChange={set('businessName')}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">Business Constitution *</label>
                <select className="form-input" value={form.businessType} onChange={set('businessType')} required>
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
              </div>
            </div>

            {/* Row 3: GSTIN & Registration Number */}
            <div className="form-row-2">
              <div className="form-group">
                <label className="form-label">
                  GSTIN <span className="form-hint" style={{ display: 'inline' }}>(15-Digit)</span>
                </label>
                <input
                  className="form-input"
                  placeholder="e.g. 29ABCDE1234F1Z5"
                  value={form.gstin}
                  onChange={(e) => setForm(f => ({ ...f, gstin: e.target.value.toUpperCase() }))}
                  maxLength={15}
                />
              </div>

              <div className="form-group">
                <label className="form-label">
                  Reg. / MSME / Trade No. <span className="form-hint" style={{ display: 'inline' }}>(if no GSTIN)</span>
                </label>
                <input
                  className="form-input"
                  placeholder="e.g. UDYAM-KR-03-001234"
                  value={form.businessRegNo}
                  onChange={set('businessRegNo')}
                />
              </div>
            </div>

            {/* Row 4: Business Address */}
            <div className="form-group">
              <label className="form-label">Registered Business Address *</label>
              <input
                className="form-input"
                placeholder="Plot/Survey No., Industrial Area, Street"
                value={form.address}
                onChange={set('address')}
                required
              />
            </div>

            {/* Row 5: City, State, Pincode */}
            <div className="form-row-2" style={{ gridTemplateColumns: 'minmax(0, 1.2fr) minmax(0, 1.2fr) minmax(0, 1fr)' }}>
              <div className="form-group">
                <label className="form-label">City *</label>
                <input
                  className="form-input"
                  placeholder="e.g. Dharwad / Bengaluru"
                  value={form.city}
                  onChange={set('city')}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">State *</label>
                <input
                  className="form-input"
                  placeholder="e.g. Karnataka"
                  value={form.state}
                  onChange={set('state')}
                  required
                />
              </div>

              <div className="form-group">
                <label className="form-label">Pincode *</label>
                <input
                  className="form-input"
                  placeholder="6 digits"
                  value={form.pincode}
                  onChange={set('pincode')}
                  maxLength={6}
                  required
                />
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
                  onChange={e => setDocFile(e.target.files[0])}
                />
              </div>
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
