import React, { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { Eye, EyeOff, Users, Truck, ArrowLeft, CheckCircle2, ShieldCheck } from 'lucide-react'
import AnimatedText from '../../components/ui/animated-text'
import toast from 'react-hot-toast'
import './AuthPages.css'

export default function RegisterPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { register } = useAuth()

  const [role,    setRole]    = useState(searchParams.get('role') || 'buyer')
  const [showPwd, setShowPwd] = useState(false)
  const [loading, setLoading] = useState(false)
  const [form,    setForm]    = useState({
    name: '', email: '', phone: '', password: '', confirmPassword: '',
    businessName: '', businessType: '',
  })

  const set = (k) => (e) => setForm(f => ({ ...f, [k]: e.target.value }))

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (form.password !== form.confirmPassword) { toast.error('Passwords do not match'); return }
    if (form.password.length < 8) { toast.error('Password must be at least 8 characters'); return }
    setLoading(true)
    try {
      const user = await register({ ...form, role })
      toast.success('Account created! Please complete your business verification.')
      navigate('/auth/verify')
    } catch (err) {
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

          <form onSubmit={handleSubmit} className="auth-form">
            {/* Perfectly sized side-by-side row: Full Name & Phone Number */}
            <div className="form-row-2">
              <div className="form-group">
                <label className="form-label">Full Name</label>
                <input
                  className="form-input"
                  placeholder="Your full name"
                  value={form.name}
                  onChange={set('name')}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">Phone Number</label>
                <input
                  className="form-input"
                  type="tel"
                  placeholder="+91 98765 43210"
                  value={form.phone}
                  onChange={set('phone')}
                  required
                />
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Email Address</label>
              <input
                className="form-input"
                type="email"
                placeholder="you@company.com"
                value={form.email}
                onChange={set('email')}
                required
                autoComplete="email"
              />
            </div>

            {/* Perfectly sized side-by-side row: Business Name & Business Type */}
            <div className="form-row-2">
              <div className="form-group">
                <label className="form-label">Business Name</label>
                <input
                  className="form-input"
                  placeholder="Your company name"
                  value={form.businessName}
                  onChange={set('businessName')}
                  required
                />
              </div>
              <div className="form-group">
                <label className="form-label">Business Type</label>
                <select
                  className="form-input"
                  value={form.businessType}
                  onChange={set('businessType')}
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
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Password</label>
              <div className="input-with-icon">
                <input
                  className="form-input"
                  type={showPwd ? 'text' : 'password'}
                  placeholder="Min. 8 characters"
                  value={form.password}
                  onChange={set('password')}
                  required
                  minLength={8}
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  className="input-icon-btn"
                  onClick={() => setShowPwd(s => !s)}
                  aria-label={showPwd ? "Hide password" : "Show password"}
                >
                  {showPwd ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <div className="form-group">
              <label className="form-label">Confirm Password</label>
              <input
                className="form-input"
                type="password"
                placeholder="Repeat your password"
                value={form.confirmPassword}
                onChange={set('confirmPassword')}
                required
                autoComplete="new-password"
              />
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
