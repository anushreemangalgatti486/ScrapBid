import React, { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { Eye, EyeOff, Users, Truck, ArrowLeft, CheckCircle2, ShieldCheck, AlertCircle, Circle } from 'lucide-react'
import AnimatedText from '../../components/ui/animated-text'
import {
  collapseSpaces,
  sanitizeMobileInput,
  validateMobileNumber,
  validateEmail,
  validatePersonName,
  validateTextLength,
  validatePassword,
  evaluatePasswordRules,
} from '../../utils/validation'
import toast from 'react-hot-toast'
import './AuthPages.css'

export default function RegisterPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { register } = useAuth()

  const [role,    setRole]    = useState(searchParams.get('role') || 'buyer')
  const [showPwd, setShowPwd] = useState(false)
  const [showConfirmPwd, setShowConfirmPwd] = useState(false)
  const [pwdTouched, setPwdTouched] = useState(false)
  const [loading, setLoading] = useState(false)
  const [errors,  setErrors]  = useState({})
  const [form,    setForm]    = useState({
    name: '', email: '', phone: '', password: '', confirmPassword: '',
    businessName: '', businessType: '',
  })

  const passwordEval = evaluatePasswordRules(form.password)

  const setFieldError = (k, msg) => setErrors(prev => {
    if (!msg && !prev[k]) return prev
    const next = { ...prev }
    if (msg) next[k] = msg
    else delete next[k]
    return next
  })

  const set = (k) => (e) => {
    const val = e.target.value
    setForm(f => ({ ...f, [k]: val }))
    if (k === 'password') {
      if (errors.password || val.length > 0) {
        setFieldError('password', validatePassword(val, { required: true }))
      }
      if (form.confirmPassword || errors.confirmPassword) {
        setFieldError('confirmPassword', form.confirmPassword === val ? '' : 'Passwords do not match.')
      }
      return
    }
    if (k === 'confirmPassword') {
      if (val || errors.confirmPassword) {
        setFieldError('confirmPassword', val === form.password ? '' : 'Passwords do not match.')
      }
      return
    }
    if (errors[k]) setFieldError(k, '')
  }

  const handlePhoneChange = (e) => {
    const { value, hadInvalidChars, exceededLength } = sanitizeMobileInput(e.target.value)
    setForm(f => ({ ...f, phone: value }))
    if (hadInvalidChars) {
      setFieldError('phone', 'Only digits (0–9) are allowed for mobile number.')
    } else if (exceededLength) {
      setFieldError('phone', 'Mobile number is restricted to 10 digits.')
    } else if (value.length > 0 && value.length === 10) {
      setFieldError('phone', validateMobileNumber(value))
    } else {
      setFieldError('phone', '')
    }
  }

  const validateAll = () => {
    const errs = {}
    const nameErr = validatePersonName(form.name, { required: true, label: 'Full name' })
    if (nameErr) errs.name = nameErr
    const phoneErr = validateMobileNumber(form.phone, { required: true })
    if (phoneErr) errs.phone = phoneErr
    const emailErr = validateEmail(form.email, { required: true })
    if (emailErr) errs.email = emailErr
    const bizErr = validateTextLength(form.businessName, { required: true, min: 2, max: 120, label: 'Business name' })
    if (bizErr) errs.businessName = bizErr
    if (!form.businessType) errs.businessType = 'Please select a business type.'
    const pwdErr = validatePassword(form.password, { required: true })
    if (pwdErr) errs.password = pwdErr
    if (!form.confirmPassword) errs.confirmPassword = 'Please confirm your password.'
    else if (form.confirmPassword !== form.password) errs.confirmPassword = 'Passwords do not match.'
    return errs
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setPwdTouched(true)
    const errs = validateAll()
    setErrors(errs)
    if (Object.keys(errs).length > 0) {
      toast.error(Object.values(errs)[0])
      return
    }
    setLoading(true)
    try {
      const payload = {
        ...form,
        name: collapseSpaces(form.name),
        email: form.email.trim().toLowerCase(),
        phone: form.phone.trim(),
        businessName: collapseSpaces(form.businessName),
        role,
      }
      await register(payload)
      toast.success('Account created! Please complete your business verification.')
      navigate('/auth/verify')
    } catch (err) {
      if (err.response?.data?.errors) {
        setErrors(prev => ({ ...prev, ...err.response.data.errors }))
      }
      const msg = err.response?.data?.message || (
        err.response
          ? 'Registration failed. Please try again.'
          : 'Unable to reach the server. It may be waking up or blocked by network/CORS — please try again shortly.'
      )
      toast.error(msg)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-page">
      {/* ── LEFT PANEL: Premium ScrapBid Branding ── */}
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
          <div className="auth-hero-tag">
            <ShieldCheck size={14} /> Official Registration Portal
          </div>
          <AnimatedText
            text="Join India's Fastest-Growing B2B Scrap Trading Network."
            className="text-2xl lg:text-3xl font-extrabold text-white leading-tight mb-3"
            animationType="words"
            staggerDelay={0.05}
            duration={0.6}
          />
          <p>Register your verified business today and trade with hundreds of KYC-approved buyers and sellers across India.</p>
        </div>

        <div className="auth-features">
          <div className="auth-feature">
            <CheckCircle2 size={18} />
            <span><b>100% Free Registration</b> — Zero onboarding charges</span>
          </div>
          <div className="auth-feature">
            <CheckCircle2 size={18} />
            <span><b>Verified within 24–48 Hours</b> — Rapid KYC review</span>
          </div>
          <div className="auth-feature">
            <CheckCircle2 size={18} />
            <span><b>Transparent Live Bidding</b> — Zero hidden brokerage</span>
          </div>
          <div className="auth-feature">
            <CheckCircle2 size={18} />
            <span><b>Digital Weighment &amp; Invoices</b> — Complete audit trail</span>
          </div>
        </div>

        {/* Floating Trust Card */}
        <div className="auth-left-trust-card">
          <div className="trust-card-stat">
            <span className="stat-num">500+</span>
            <span className="stat-desc">Verified Businesses</span>
          </div>
          <div className="trust-card-divider" />
          <div className="trust-card-stat">
            <span className="stat-num">₹50 Cr+</span>
            <span className="stat-desc">Auction Volume</span>
          </div>
        </div>
      </div>

      {/* ── RIGHT PANEL: Clean Form Card ── */}
      <div className="auth-right">
        <div className="auth-card">
          <Link to="/" className="auth-mobile-back">
            <ArrowLeft size={14} /> Back to Home
          </Link>
          <h2 className="auth-title">Create Account</h2>
          <p className="auth-subtitle">Register your business to begin trading on ScrapBid.</p>

          {/* Role selector tabs */}
          <div className="role-selector">
            <button
              type="button"
              className={`role-btn buyer-role-btn ${role === 'buyer' ? 'active' : ''}`}
              onClick={() => setRole('buyer')}
            >
              <Users size={18} /> <span>Register as Buyer</span>
            </button>
            <button
              type="button"
              className={`role-btn seller-role-btn ${role === 'seller' ? 'active' : ''}`}
              onClick={() => setRole('seller')}
            >
              <Truck size={18} /> <span>Register as Seller</span>
            </button>
          </div>

          <form onSubmit={handleSubmit} className="auth-form" noValidate>
            {/* Perfectly sized side-by-side row: Full Name & Phone Number */}
            <div className="form-row-2">
              <div className="form-group">
                <label className="form-label">Full Name *</label>
                <input
                  className={`form-input ${errors.name ? 'form-input-error' : ''}`}
                  placeholder="Your full name"
                  value={form.name}
                  onChange={set('name')}
                  onBlur={() => setFieldError('name', validatePersonName(form.name, { required: true, label: 'Full name' }))}
                  aria-invalid={Boolean(errors.name)}
                  required
                />
                {errors.name && <span className="form-error" role="alert"><AlertCircle size={12} style={{ flexShrink: 0, marginTop: 2 }} /> {errors.name}</span>}
              </div>
              <div className="form-group">
                <label className="form-label">Mobile Number *</label>
                <input
                  className={`form-input ${errors.phone ? 'form-input-error' : ''}`}
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  autoComplete="tel-national"
                  placeholder="9876543210"
                  value={form.phone}
                  onChange={handlePhoneChange}
                  onBlur={() => setFieldError('phone', validateMobileNumber(form.phone, { required: true }))}
                  aria-invalid={Boolean(errors.phone)}
                  required
                />
                {errors.phone && <span className="form-error" role="alert"><AlertCircle size={12} style={{ flexShrink: 0, marginTop: 2 }} /> {errors.phone}</span>}
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Email Address *</label>
              <input
                className={`form-input ${errors.email ? 'form-input-error' : ''}`}
                type="email"
                placeholder="you@company.com"
                value={form.email}
                onChange={set('email')}
                onBlur={() => setFieldError('email', validateEmail(form.email, { required: true }))}
                aria-invalid={Boolean(errors.email)}
                required
                autoComplete="email"
              />
              {errors.email && <span className="form-error" role="alert"><AlertCircle size={12} style={{ flexShrink: 0, marginTop: 2 }} /> {errors.email}</span>}
            </div>

            {/* Perfectly sized side-by-side row: Business Name & Business Type */}
            <div className="form-row-2">
              <div className="form-group">
                <label className="form-label">Business Name *</label>
                <input
                  className={`form-input ${errors.businessName ? 'form-input-error' : ''}`}
                  placeholder="Your company name"
                  value={form.businessName}
                  onChange={set('businessName')}
                  onBlur={() => setFieldError('businessName', validateTextLength(form.businessName, { required: true, min: 2, max: 120, label: 'Business name' }))}
                  aria-invalid={Boolean(errors.businessName)}
                  required
                />
                {errors.businessName && <span className="form-error" role="alert"><AlertCircle size={12} style={{ flexShrink: 0, marginTop: 2 }} /> {errors.businessName}</span>}
              </div>
              <div className="form-group">
                <label className="form-label">Business Type *</label>
                <select
                  className={`form-input ${errors.businessType ? 'form-input-error' : ''}`}
                  value={form.businessType}
                  onChange={set('businessType')}
                  onBlur={() => setFieldError('businessType', form.businessType ? '' : 'Please select a business type.')}
                  aria-invalid={Boolean(errors.businessType)}
                  required
                >
                  <option value="">Select type</option>
                  <option value="proprietorship">Proprietorship</option>
                  <option value="partnership">Partnership</option>
                  <option value="private_limited">Private Limited</option>
                  <option value="public_limited">Public Limited</option>
                  <option value="llp">LLP</option>
                  <option value="other">Other</option>
                </select>
                {errors.businessType && <span className="form-error" role="alert"><AlertCircle size={12} style={{ flexShrink: 0, marginTop: 2 }} /> {errors.businessType}</span>}
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Password *</label>
              <div className="input-with-icon">
                <input
                  id="register-password"
                  className={`form-input ${errors.password ? 'form-input-error' : ''}`}
                  type={showPwd ? 'text' : 'password'}
                  placeholder="8–64 chars with uppercase, lowercase, digit & symbol"
                  value={form.password}
                  onChange={set('password')}
                  onBlur={() => {
                    setPwdTouched(true)
                    setFieldError('password', validatePassword(form.password, { required: true }))
                  }}
                  aria-invalid={Boolean(errors.password)}
                  required
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  className="input-icon-btn"
                  onClick={() => setShowPwd(s => !s)}
                  aria-label={showPwd ? 'Hide password' : 'Show password'}
                >
                  {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {errors.password && <span className="form-error" role="alert"><AlertCircle size={12} style={{ flexShrink: 0, marginTop: 2 }} /> {errors.password}</span>}

              {/* Live Password Strength Indicator & Checklist */}
              <div className="password-strength-wrap" aria-live="polite">
                <div className="password-strength-header">
                  <span>Password Strength</span>
                  <span
                    className={`password-strength-label ${passwordEval.strength.level || 'none'}`}
                    data-testid="password-strength-label"
                  >
                    {passwordEval.strength.label || 'Not entered'}
                  </span>
                </div>
                <div className="password-strength-track">
                  <div
                    className={`password-strength-fill ${passwordEval.strength.level || ''}`}
                    style={{ width: `${passwordEval.strength.percent}%` }}
                  />
                </div>
                <ul className="password-req-list">
                  {passwordEval.rules.map((rule) => {
                    const showFail = (pwdTouched || form.password.length > 0) && !rule.met
                    return (
                      <li
                        key={rule.key}
                        className={`password-req-item ${rule.met ? 'met' : showFail ? 'unmet-active' : ''}`}
                        data-rule={rule.key}
                        data-met={String(rule.met)}
                      >
                        {rule.met ? <CheckCircle2 size={13} /> : <Circle size={13} />}
                        <span>{rule.label}</span>
                      </li>
                    )
                  })}
                </ul>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Confirm Password *</label>
              <div className="input-with-icon">
                <input
                  id="register-confirm-password"
                  className={`form-input ${errors.confirmPassword ? 'form-input-error' : ''}`}
                  type={showConfirmPwd ? 'text' : 'password'}
                  placeholder="Repeat your password"
                  value={form.confirmPassword}
                  onChange={set('confirmPassword')}
                  onBlur={() => setFieldError(
                    'confirmPassword',
                    !form.confirmPassword
                      ? 'Please confirm your password.'
                      : form.confirmPassword === form.password
                        ? ''
                        : 'Passwords do not match.'
                  )}
                  aria-invalid={Boolean(errors.confirmPassword)}
                  required
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  className="input-icon-btn"
                  onClick={() => setShowConfirmPwd(s => !s)}
                  aria-label={showConfirmPwd ? 'Hide confirm password' : 'Show confirm password'}
                >
                  {showConfirmPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {errors.confirmPassword && <span className="form-error" role="alert"><AlertCircle size={12} style={{ flexShrink: 0, marginTop: 2 }} /> {errors.confirmPassword}</span>}
            </div>

            <p className="form-hint">
              By registering you agree to ScrapBid's <a href="#" className="auth-link">Terms of Service</a> and <a href="#" className="auth-link">Privacy Policy</a>.
            </p>

            <button type="submit" className="btn btn-primary w-full auth-submit-btn" disabled={loading}>
              {loading ? <><div className="spinner" /> Creating account...</> : `Create ${role === 'buyer' ? 'Buyer' : 'Seller'} Account`}
            </button>
          </form>

          <p className="auth-switch">
            Already have an account?{' '}
            <Link to={`/auth/login?role=${role}`} className="auth-link">Sign in</Link>
          </p>
        </div>
      </div>
    </div>
  )
}
