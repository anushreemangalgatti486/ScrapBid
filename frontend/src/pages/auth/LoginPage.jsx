import React, { useState, useEffect } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { Eye, EyeOff, ShieldCheck, Users, Truck, ArrowLeft } from 'lucide-react'
import GoogleAuthButton from '../../components/common/GoogleAuthButton'
import AnimatedText from '../../components/ui/animated-text'
import { validateEmail } from '../../utils/validation'
import toast from 'react-hot-toast'
import './AuthPages.css'

const ROLES = [
  { id: 'buyer',  label: 'Buyer',  icon: <Users size={17} />,       color: 'buyer-role-btn' },
  { id: 'seller', label: 'Seller', icon: <Truck size={17} />,       color: 'seller-role-btn' },
  { id: 'admin',  label: 'Admin',  icon: <ShieldCheck size={17} />, color: 'admin-role-btn' },
]

export default function LoginPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { login } = useAuth()

  const [role,     setRole]     = useState(searchParams.get('role') || 'buyer')
  const [email,    setEmail]    = useState('')
  const [password, setPassword] = useState('')
  const [showPwd,  setShowPwd]  = useState(false)
  const [loading,  setLoading]  = useState(false)
  const [suggestGoogle, setSuggestGoogle] = useState(false)
  const [errors,   setErrors]   = useState({})

  const handleSubmit = async (e) => {
    e.preventDefault()
    const emailErr = validateEmail(email, { required: true })
    const passwordErr = !password ? 'Password is required' : ''
    if (emailErr || passwordErr) {
      setErrors({ email: emailErr, password: passwordErr })
      toast.error(emailErr || passwordErr)
      return
    }
    setErrors({})
    setLoading(true)
    try {
      const user = await login(email.trim().toLowerCase(), password, role)
      if (['seller', 'buyer'].includes(user.role) && user.verificationStatus !== 'approved') {
        const roleLabel = user.role === 'seller' ? 'seller' : 'buyer'
        if (user.verificationStatus === 'pending') {
          toast(`Your ${roleLabel} account is under review. Awaiting admin approval.`, { icon: '⏳' })
        } else if (user.verificationStatus === 'rejected') {
          toast.error('Your verification was rejected. Please review and update your details.')
        } else {
          toast(`Please enter your ${roleLabel} business information for verification.`, { icon: 'ℹ️' })
        }
        navigate('/auth/verify')
        return
      }

      toast.success(`Welcome back, ${user.name?.split(' ')[0]}!`)
      if (user.role === 'buyer')  navigate('/buyer/overview')
      else if (user.role === 'seller') navigate('/seller/overview')
      else if (user.role === 'admin')  navigate('/admin/overview')
    } catch (err) {
      const msg = err.response?.data?.message || (
        err.response
          ? 'Login failed. Please check your credentials.'
          : 'Unable to reach the server. It may be waking up or blocked by network/CORS — please try again shortly.'
      )
      if (msg.includes('Google Sign-In')) {
        setSuggestGoogle(true)
      }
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

        <Link to="/" className="auth-back-link"><ArrowLeft size={15} /> Back to Home</Link>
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
            <ShieldCheck size={14} /> Official Member Portal
          </div>
          <AnimatedText
            text="Welcome Back to India's Verified B2B Scrap Marketplace."
            className="text-2xl lg:text-3xl font-extrabold text-white leading-tight mb-3"
            animationType="words"
            staggerDelay={0.05}
            duration={0.6}
          />
          <p>Log in to access your live bidding room, manage listings, place competitive bids and track your transactions securely.</p>
        </div>
        <div className="auth-features">
          <div className="auth-feature"><ShieldCheck size={18} /> <span><b>100% KYC Verified</b> Business Network</span></div>
          <div className="auth-feature"><Users       size={18} /> <span><b>500+ Active Companies</b> Pan-India</span></div>
          <div className="auth-feature"><Truck       size={18} /> <span><b>Verified Logistics</b> &amp; Digital Weighment</span></div>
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
            <span className="stat-desc">Trade Volume</span>
          </div>
        </div>
      </div>

      <div className="auth-right">
        <div className="auth-card">
          <Link to="/" className="auth-mobile-back">
            <ArrowLeft size={14} /> Back to Home
          </Link>
          <h2 className="auth-title">Sign In</h2>
          <p className="auth-subtitle">Choose your role and sign in to your account.</p>

          {/* Role selector */}
          <div className="role-selector role-selector-3">
            {ROLES.map(r => (
              <button
                key={r.id}
                type="button"
                className={`role-btn ${r.color} ${role === r.id ? 'active' : ''}`}
                onClick={() => setRole(r.id)}
              >
                {r.icon}
                <span>{r.label}</span>
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="auth-form" noValidate>
            <div className="form-group">
              <label className="form-label">Email Address</label>
              <input
                type="email"
                className={`form-input ${errors.email ? 'form-input-error' : ''}`}
                placeholder="you@company.com"
                value={email}
                onChange={e => {
                  const val = e.target.value
                  setEmail(val)
                  setSuggestGoogle(false)
                  if (errors.email) setErrors(prev => ({ ...prev, email: validateEmail(val, { required: true }) }))
                  if (val.trim().toLowerCase().startsWith('admin@') && role !== 'admin') {
                    setRole('admin')
                  }
                }}
                onBlur={() => setErrors(prev => ({ ...prev, email: validateEmail(email, { required: true }) }))}
                aria-invalid={Boolean(errors.email)}
                required
                autoComplete="email"
              />
              {errors.email && <div className="form-error">{errors.email}</div>}
            </div>

            <div className="form-group">
              <label className="form-label" style={{ display: 'flex', justifyContent: 'space-between' }}>
                Password
                <Link to="/auth/forgot-password" className="auth-link">Forgot password?</Link>
              </label>
              <div className="input-with-icon">
                <input
                  type={showPwd ? 'text' : 'password'}
                  className={`form-input ${errors.password ? 'form-input-error' : ''}`}
                  placeholder="Your password"
                  value={password}
                  onChange={e => {
                    const val = e.target.value
                    setPassword(val)
                    if (errors.password) setErrors(prev => ({ ...prev, password: val ? '' : 'Password is required' }))
                  }}
                  aria-invalid={Boolean(errors.password)}
                  required
                  autoComplete="current-password"
                />
                <button type="button" className="input-icon-btn" onClick={() => setShowPwd(s => !s)}>
                  {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
              {errors.password && <div className="form-error">{errors.password}</div>}
            </div>

            <button type="submit" className="btn btn-primary w-full btn-lg" disabled={loading}>
              {loading ? <><div className="spinner" /> Signing in...</> : `Sign In as ${ROLES.find(r => r.id === role)?.label}`}
            </button>
          </form>

          {role !== 'admin' && (
            <>
              <div className="auth-divider"><span>or</span></div>
              {suggestGoogle && (
                <div className="google-account-banner">
                  <div className="google-account-banner-header">
                    <span className="google-badge-dot" />
                    <strong>Google Sign-In Account Detected</strong>
                  </div>
                  <p>This email is linked to Google. Click below to sign in instantly:</p>
                </div>
              )}
              <GoogleAuthButton role={role} disabled={loading} highlight={suggestGoogle} />
              <p className="auth-switch">
                Don't have an account?{' '}
                <Link to={`/auth/register?role=${role}`} className="auth-link">
                  Register as {role === 'buyer' ? 'Buyer' : 'Seller'}
                </Link>
              </p>
            </>
          )}

          <div className="auth-divider"><span>Secure login — ScrapBid</span></div>
        </div>
      </div>
    </div>
  )
}
