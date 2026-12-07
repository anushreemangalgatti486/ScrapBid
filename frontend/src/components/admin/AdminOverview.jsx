import React, { useEffect, useState, useMemo, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Users, Package, Gavel, IndianRupee, Percent, ShieldCheck, CheckCircle2,
  XCircle, Clock, AlertCircle, Search, Download, Eye, Check, X,
  Pause, Play, ArrowRight, BarChart3, Box, Bell, RefreshCw, ChevronRight
} from 'lucide-react'
import {
  ResponsiveContainer, LineChart, Line, AreaChart, Area,
  XAxis, YAxis, Tooltip, CartesianGrid, PieChart, Pie, Cell
} from 'recharts'
import { format } from 'date-fns'
import toast from 'react-hot-toast'
import { adminAPI } from '../../services/api'
import { useAuth } from '../../context/AuthContext'
import { getImageUrl } from '../../utils/imageUrl'
import './AdminComponents.css'

// Reusable SVG Sparkline Component
function Sparkline({ color = '#16A34A', path = 'M0,28 Q18,30 32,18 T58,22 T80,10 T90,6' }) {
  const gradId = `spark-${color.replace('#', '')}`
  return (
    <svg className="ad-stat-sparkline" viewBox="0 0 90 38" fill="none">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.25" />
          <stop offset="100%" stopColor={color} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <path
        d={`${path} L90,38 L0,38 Z`}
        fill={`url(#${gradId})`}
      />
      <path
        d={path}
        stroke={color}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

// Compact currency formatter for B2B dashboards
function formatCurrencyCompact(num) {
  const val = Number(num) || 0
  if (val >= 10000000) return `₹${(val / 10000000).toFixed(1)}Cr`
  if (val >= 100000) return `₹${(val / 100000).toFixed(1)}L`
  if (val >= 1000) return `₹${(val / 1000).toFixed(1)}k`
  return `₹${val.toLocaleString('en-IN')}`
}

// Color palette for material category donut
const CATEGORY_COLORS = ['#10B981', '#0284C7', '#F59E0B', '#8B5CF6', '#EC4899', '#64748B']

export default function AdminOverview({ setTitle }) {
  const navigate = useNavigate()
  const { user: currentAdmin } = useAuth()

  useEffect(() => {
    if (setTitle) setTitle('Dashboard')
  }, [setTitle])

  // Component states
  const [stats, setStats] = useState(null)
  const [users, setUsers] = useState([])
  const [loading, setLoading] = useState(true)
  const [timeRange, setTimeRange] = useState('30D')
  const [searchQuery, setSearchQuery] = useState('')
  const [roleFilter, setRoleFilter] = useState('ALL')
  const [selectedUser, setSelectedUser] = useState(null)
  const [rejectModalUser, setRejectModalUser] = useState(null)
  const [rejectReason, setRejectReason] = useState('')
  const [actionBusy, setActionBusy] = useState(null)

  // Fetch Stats and Users
  const fetchData = useCallback(async () => {
    try {
      const [statsRes, usersRes] = await Promise.all([
        adminAPI.getStats(),
        adminAPI.getUsers(),
      ])
      setStats(statsRes.data || {})
      setUsers(usersRes.data?.users || [])
    } catch (err) {
      console.error('Failed to load admin overview data:', err)
      toast.error('Failed to load latest platform statistics')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchData()
  }, [fetchData])

  // Filtered users for the Users Management table
  const filteredUsers = useMemo(() => {
    return users.filter(u => {
      const matchesRole = roleFilter === 'ALL' || u.role?.toLowerCase() === roleFilter.toLowerCase()
      const q = searchQuery.toLowerCase().trim()
      const matchesSearch = !q ||
        (u.name && u.name.toLowerCase().includes(q)) ||
        (u.email && u.email.toLowerCase().includes(q)) ||
        (u.businessName && u.businessName.toLowerCase().includes(q))
      return matchesRole && matchesSearch
    })
  }, [users, roleFilter, searchQuery])

  // CSV Export for Users
  const handleExportCSV = () => {
    if (!filteredUsers.length) {
      toast.error('No users to export')
      return
    }

    const headers = ['Name', 'Email', 'Role', 'Business Name', 'Verification Status', 'Active', 'Registered On']
    const rows = filteredUsers.map(u => [
      `"${(u.name || '').replace(/"/g, '""')}"`,
      `"${(u.email || '').replace(/"/g, '""')}"`,
      `"${(u.role || '').toUpperCase()}"`,
      `"${(u.businessName || u.businessProfile?.businessName || '—').replace(/"/g, '""')}"`,
      `"${(u.verificationStatus || 'unverified').toUpperCase()}"`,
      `"${u.isActive !== false ? 'Active' : 'Suspended'}"`,
      `"${u.createdAt ? format(new Date(u.createdAt), 'dd MMM yyyy') : '—'}"`,
    ])

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n')
    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute('download', `scrapbid_users_${format(new Date(), 'yyyy-MM-dd')}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    toast.success('Users exported successfully')
  }

  // User Actions: Suspend / Activate
  const handleToggleSuspend = async (u) => {
    if (u.role === 'admin') {
      toast.error('Cannot suspend an Administrator account')
      return
    }
    const nextActive = u.isActive === false ? true : false
    const actionText = nextActive ? 'activate' : 'suspend'
    if (!window.confirm(`Are you sure you want to ${actionText} ${u.name} (${u.email})?`)) return

    setActionBusy(`suspend_${u._id}`)
    try {
      await adminAPI.suspendUser(u._id, nextActive)
      toast.success(`User ${u.name} has been ${nextActive ? 'activated' : 'suspended'}`)
      setUsers(prev => prev.map(item => item._id === u._id ? { ...item, isActive: nextActive } : item))
    } catch (err) {
      toast.error(err.response?.data?.message || `Failed to ${actionText} user`)
    } finally {
      setActionBusy(null)
    }
  }

  // Quick Verification Approval
  const handleApproveVerification = async (u) => {
    if (!window.confirm(`Approve business verification for ${u.name} (${u.businessName || 'Business'})?`)) return
    setActionBusy(`approve_${u._id}`)
    try {
      await adminAPI.approve(u._id)
      toast.success(`Business verification approved for ${u.name}`)
      setUsers(prev => prev.map(item => item._id === u._id ? { ...item, verificationStatus: 'approved' } : item))
      fetchData()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to approve verification')
    } finally {
      setActionBusy(null)
    }
  }

  // Submit Verification Rejection
  const handleSubmitReject = async () => {
    if (!rejectModalUser) return
    if (!rejectReason.trim()) {
      toast.error('Please specify a rejection reason')
      return
    }
    setActionBusy(`reject_${rejectModalUser._id}`)
    try {
      await adminAPI.reject(rejectModalUser._id, rejectReason.trim())
      toast.success(`Verification rejected for ${rejectModalUser.name}`)
      setUsers(prev => prev.map(item => item._id === rejectModalUser._id ? { ...item, verificationStatus: 'rejected', rejectionReason: rejectReason } : item))
      setRejectModalUser(null)
      setRejectReason('')
      fetchData()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to reject verification')
    } finally {
      setActionBusy(null)
    }
  }

  // Timeline dataset based on selected time range
  const chartData = useMemo(() => {
    if (stats?.overviewTimeline && stats.overviewTimeline.length > 0) {
      return stats.overviewTimeline
    }
    const u = stats?.totalUsers || 0
    const l = stats?.totalListings || 0
    const t = stats?.totalTransactions || 0
    return [
      { label: 'Week 1', users: Math.max(0, Math.round(u * 0.7)), listings: Math.max(0, Math.round(l * 0.6)), transactions: Math.max(0, Math.round(t * 0.5)) },
      { label: 'Week 2', users: Math.max(0, Math.round(u * 0.85)), listings: Math.max(0, Math.round(l * 0.8)), transactions: Math.max(0, Math.round(t * 0.75)) },
      { label: 'Today',  users: u, listings: l, transactions: t },
    ]
  }, [stats, timeRange])

  // Category breakdown for donut chart
  const categoryData = useMemo(() => {
    if (stats?.categoryBreakdown && stats.categoryBreakdown.length > 0) {
      return stats.categoryBreakdown
    }
    return []
  }, [stats])

  const pendingKYCCount = stats?.pendingVerifications || 0
  const recentApplicants = stats?.recentPendingVerifications || []

  return (
    <div className="ad-root">
      {/* ─── 1. TOP SECTION: Welcome Banner + Business Verification Requests ─── */}
      <div className="ad-top-grid">
        {/* Welcome Banner */}
        <div className="ad-welcome-banner">
          <h1 className="ad-banner-title">Welcome back, Admin! 👋</h1>
          <p className="ad-banner-subtitle">
            Here's what's happening on your platform today.
          </p>

          {/* Scrap Recycling Visual Artwork */}
          <div className="ad-banner-art">
            {/* Metal Scrap Pipes and Beams SVG */}
            <svg className="ad-art-pipes" viewBox="0 0 160 100" fill="none">
              <defs>
                <linearGradient id="pipeGrad1" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#71717A" />
                  <stop offset="50%" stopColor="#D4D4D8" />
                  <stop offset="100%" stopColor="#52525B" />
                </linearGradient>
                <linearGradient id="pipeGrad2" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#B45309" />
                  <stop offset="50%" stopColor="#FDE68A" />
                  <stop offset="100%" stopColor="#78350F" />
                </linearGradient>
                <linearGradient id="pipeGrad3" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#3F3F46" />
                  <stop offset="60%" stopColor="#A1A1AA" />
                  <stop offset="100%" stopColor="#27272A" />
                </linearGradient>
              </defs>
              {/* Crossed I-beams & cylinders */}
              <rect x="15" y="42" width="130" height="16" rx="4" transform="rotate(-14 15 42)" fill="url(#pipeGrad1)" filter="drop-shadow(0 4px 6px rgba(0,0,0,0.18))" />
              <rect x="25" y="25" width="120" height="14" rx="3" transform="rotate(18 25 25)" fill="url(#pipeGrad2)" opacity="0.9" />
              <rect x="40" y="52" width="110" height="12" rx="3" transform="rotate(-6 40 52)" fill="url(#pipeGrad3)" />
              <circle cx="28" cy="62" r="10" fill="#71717A" stroke="#E4E4E7" strokeWidth="2.5" />
              <circle cx="135" cy="38" r="8" fill="#A1A1AA" stroke="#F4F4F5" strokeWidth="2" />
            </svg>

            {/* Glowing 3D-styled Recycling Möbius Emblem SVG */}
            <svg className="ad-art-recycle" viewBox="0 0 100 100" fill="none">
              <defs>
                <linearGradient id="recycGreen1" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#34D399" />
                  <stop offset="100%" stopColor="#059669" />
                </linearGradient>
                <linearGradient id="recycGreen2" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#10B981" />
                  <stop offset="100%" stopColor="#047857" />
                </linearGradient>
                <linearGradient id="recycGreen3" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#6EE7B7" />
                  <stop offset="100%" stopColor="#065F46" />
                </linearGradient>
                <filter id="recycGlow" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur stdDeviation="4" result="blur" />
                  <feComposite in="SourceGraphic" in2="blur" operator="over" />
                </filter>
              </defs>
              <g filter="url(#recycGlow)">
                {/* Arrow 1: Top Right loop */}
                <path d="M50 14 L68 14 L75 26 L65 42 L55 24 Z" fill="url(#recycGreen1)" />
                <path d="M68 10 L84 20 L68 30 Z" fill="#34D399" />
                {/* Arrow 2: Bottom Right to Bottom Left */}
                <path d="M75 52 L66 68 L50 68 L32 68 L42 50 Z" fill="url(#recycGreen2)" />
                <path d="M38 78 L22 68 L38 58 Z" fill="#10B981" />
                {/* Arrow 3: Bottom Left to Top Left */}
                <path d="M26 48 L35 32 L44 48 L44 58 L32 58 Z" fill="url(#recycGreen3)" />
                <path d="M42 22 L46 38 L30 38 Z" fill="#6EE7B7" />
              </g>
            </svg>
          </div>
        </div>

        {/* Business Verification Requests Card */}
        <div className="ad-kyc-card">
          <div>
            <div className="ad-kyc-header">
              <div className="ad-kyc-title-wrap">
                <div className="ad-kyc-icon-bell">
                  <Bell size={16} />
                </div>
                <h3 className="ad-kyc-title">Business Verification Requests</h3>
              </div>
              <Link to="/admin/verifications" className="ad-kyc-view-all">
                View All <ChevronRight size={13} />
              </Link>
            </div>

            <div className="ad-kyc-badge">
              <Clock size={12} />
              {pendingKYCCount} Pending
            </div>

            <p className="ad-kyc-desc">
              Review and approve new business requests
            </p>
          </div>

          <div className="ad-kyc-mid-row">
            {/* Applicant initials circles */}
            <div className="ad-kyc-initials-group">
              {recentApplicants.length === 0 ? (
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>All caught up</span>
              ) : (
                recentApplicants.slice(0, 4).map((app, idx) => {
                  const colors = ['#FEF3C7', '#DBEAFE', '#DCFCE7', '#F3E8FF']
                  const textColors = ['#B45309', '#1D4ED8', '#15803D', '#7E22CE']
                  return (
                    <div
                      key={idx}
                      className="ad-kyc-initial-circle"
                      style={{ background: colors[idx % colors.length], color: textColors[idx % textColors.length] }}
                      title={app.name || 'Applicant'}
                    >
                      {app.initial || app.name?.charAt(0)?.toUpperCase() || 'U'}
                    </div>
                  )
                })
              )}
            </div>

            {/* Checklist Clipboard Graphic SVG */}
            <svg className="ad-kyc-clipboard-art" viewBox="0 0 48 48" fill="none">
              <rect x="8" y="10" width="32" height="34" rx="6" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="2" />
              <rect x="16" y="6" width="16" height="8" rx="3" fill="#16A34A" />
              <circle cx="24" cy="10" r="2" fill="#FFFFFF" />
              {/* Checklines */}
              <line x1="16" y1="20" x2="32" y2="20" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
              <line x1="16" y1="26" x2="28" y2="26" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
              <line x1="16" y1="32" x2="24" y2="32" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
              {/* Green verification shield mark */}
              <circle cx="36" cy="36" r="8" fill="#16A34A" />
              <path d="M33 36 L35.5 38.5 L40 33.5" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>

          <Link to="/admin/verifications" className="ad-kyc-cta">
            Review Now <ArrowRight size={15} />
          </Link>
        </div>
      </div>

      {/* ─── 2. STATISTICS GRID (4 Cards) ─── */}
      <div className="ad-stats-grid">
        {/* Total Users */}
        <div className="ad-stat-card" onClick={() => navigate('/admin/users')}>
          <div className="ad-stat-top">
            <div className="ad-stat-icon-box green">
              <Users size={22} />
            </div>
            <div>
              <div className="ad-stat-label">Total Users</div>
            </div>
          </div>
          <div className="ad-stat-mid">
            <div className="ad-stat-num">
              {Number(stats?.totalUsers ?? 0).toLocaleString('en-IN')}
            </div>
            <Sparkline color="#16A34A" path="M0,28 Q18,30 32,18 T58,22 T80,10 T90,6" />
          </div>
          <div className="ad-stat-trend">
            <span>↑ {stats?.growth?.users || '+12%'}</span>
            <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>from last month</span>
          </div>
        </div>

        {/* Total Listings */}
        <div className="ad-stat-card" onClick={() => navigate('/admin/listings')}>
          <div className="ad-stat-top">
            <div className="ad-stat-icon-box blue">
              <Package size={22} />
            </div>
            <div>
              <div className="ad-stat-label">Total Listings</div>
            </div>
          </div>
          <div className="ad-stat-mid">
            <div className="ad-stat-num">
              {Number(stats?.totalListings ?? 0).toLocaleString('en-IN')}
            </div>
            <Sparkline color="#0284C7" path="M0,26 Q16,14 34,22 T56,12 T78,16 T90,8" />
          </div>
          <div className="ad-stat-trend" style={{ color: '#0284C7' }}>
            <span>↑ {stats?.growth?.listings || '+8%'}</span>
            <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>from last month</span>
          </div>
        </div>

        {/* Active Auctions */}
        <div className="ad-stat-card" onClick={() => navigate('/admin/auctions')}>
          <div className="ad-stat-top">
            <div className="ad-stat-icon-box orange">
              <Gavel size={22} />
            </div>
            <div>
              <div className="ad-stat-label">Active Auctions</div>
            </div>
          </div>
          <div className="ad-stat-mid">
            <div className="ad-stat-num">
              {Number(stats?.activeAuctions ?? 0).toLocaleString('en-IN')}
            </div>
            <Sparkline color="#EA580C" path="M0,30 Q20,28 36,16 T60,24 T76,14 T90,7" />
          </div>
          <div className="ad-stat-trend" style={{ color: '#EA580C' }}>
            <span>↑ {stats?.growth?.auctions || '+15%'}</span>
            <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>from last month</span>
          </div>
        </div>

        {/* Platform GMV */}
        <div className="ad-stat-card" onClick={() => navigate('/admin/transactions')}>
          <div className="ad-stat-top">
            <div className="ad-stat-icon-box purple">
              <IndianRupee size={22} />
            </div>
            <div>
              <div className="ad-stat-label">Platform GMV</div>
            </div>
          </div>
          <div className="ad-stat-mid">
            <div className="ad-stat-num">
              {formatCurrencyCompact(stats?.totalRevenue ?? 0)}
            </div>
            <Sparkline color="#9333EA" path="M0,26 Q18,20 36,28 T58,16 T78,12 T90,5" />
          </div>
          <div className="ad-stat-trend" style={{ color: '#9333EA' }}>
            <span>↑ {stats?.growth?.transactions || '+20%'}</span>
            <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>gross value</span>
          </div>
        </div>

        {/* Platform Commission (1% Buyer + 1% Seller = 2%) */}
        <div className="ad-stat-card" onClick={() => navigate('/admin/transactions')}>
          <div className="ad-stat-top">
            <div className="ad-stat-icon-box emerald">
              <Percent size={22} />
            </div>
            <div>
              <div className="ad-stat-label">Admin Commission</div>
            </div>
          </div>
          <div className="ad-stat-mid">
            <div className="ad-stat-num" style={{ color: '#059669' }}>
              {formatCurrencyCompact(stats?.totalCommissionRevenue ?? (Math.round((stats?.totalRevenue || 0) * 0.02)))}
            </div>
            <Sparkline color="#059669" path="M0,28 Q16,22 34,26 T56,14 T76,10 T90,4" />
          </div>
          <div className="ad-stat-trend" style={{ color: '#059669' }}>
            <span>2% Platform Fee</span>
            <span style={{ color: 'var(--text-muted)', fontWeight: 500 }}>(1% B + 1% S)</span>
          </div>
        </div>
      </div>

      {/* ─── 3. MIDDLE SECTION: Platform Overview + Material Categories + Promo ─── */}
      <div className="ad-middle-grid">
        {/* Platform Overview Line Chart */}
        <div className="ad-card">
          <div className="ad-card-header">
            <div className="ad-card-title-group">
              <div className="ad-card-icon-pill">
                <BarChart3 size={17} />
              </div>
              <h3 className="ad-card-title">Platform Overview</h3>
            </div>

            {/* Time range pills */}
            <div className="ad-time-pills">
              {['7D', '30D', '3M', '1Y'].map(t => (
                <button
                  key={t}
                  className={`ad-pill-btn ${timeRange === t ? 'active' : ''}`}
                  onClick={() => setTimeRange(t)}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          {/* Chart series legend */}
          <div className="ad-chart-legend">
            <div className="ad-cl-item">
              <span className="ad-cl-dot" style={{ background: '#16A34A' }} />
              <span>Users</span>
            </div>
            <div className="ad-cl-item">
              <span className="ad-cl-dot" style={{ background: '#0284C7' }} />
              <span>Listings</span>
            </div>
            <div className="ad-cl-item">
              <span className="ad-cl-dot" style={{ background: '#EA580C' }} />
              <span>Transactions</span>
            </div>
          </div>

          {/* Responsive Multi-line Chart */}
          <div style={{ width: '100%', height: 215 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="userGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#16A34A" stopOpacity="0.15" />
                    <stop offset="100%" stopColor="#16A34A" stopOpacity="0.0" />
                  </linearGradient>
                  <linearGradient id="listingGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#0284C7" stopOpacity="0.12" />
                    <stop offset="100%" stopColor="#0284C7" stopOpacity="0.0" />
                  </linearGradient>
                  <linearGradient id="txGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#EA580C" stopOpacity="0.10" />
                    <stop offset="100%" stopColor="#EA580C" stopOpacity="0.0" />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(0,0,0,0.06)" />
                <XAxis dataKey="label" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} />
                <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: 'var(--text-muted)' }} tickFormatter={v => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: 'var(--bg-card)',
                    borderColor: 'var(--border-medium)',
                    borderRadius: 12,
                    boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
                    fontSize: '0.82rem',
                    color: 'var(--text-primary)',
                  }}
                  formatter={(value, name) => [Number(value).toLocaleString('en-IN'), name]}
                />
                <Area type="monotone" dataKey="users" stroke="#16A34A" strokeWidth={2.8} fill="url(#userGrad)" dot={{ r: 3.5, fill: '#16A34A', strokeWidth: 1, stroke: '#FFFFFF' }} activeDot={{ r: 6 }} />
                <Area type="monotone" dataKey="listings" stroke="#0284C7" strokeWidth={2.8} fill="url(#listingGrad)" dot={{ r: 3.5, fill: '#0284C7', strokeWidth: 1, stroke: '#FFFFFF' }} activeDot={{ r: 6 }} />
                <Area type="monotone" dataKey="transactions" stroke="#EA580C" strokeWidth={2.8} fill="url(#txGrad)" dot={{ r: 3.5, fill: '#EA580C', strokeWidth: 1, stroke: '#FFFFFF' }} activeDot={{ r: 6 }} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Material Categories Donut Chart */}
        <div className="ad-card">
          <div className="ad-card-header">
            <div className="ad-card-title-group">
              <div className="ad-card-icon-pill">
                <Box size={17} />
              </div>
              <h3 className="ad-card-title">Material Categories</h3>
            </div>
          </div>

          <div className="ad-donut-wrap">
            <ResponsiveContainer width="100%" height={160}>
              <PieChart>
                <Pie
                  data={categoryData}
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={74}
                  paddingAngle={4}
                  dataKey="count"
                >
                  {categoryData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={CATEGORY_COLORS[index % CATEGORY_COLORS.length]} stroke="none" />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(value, name, item) => [
                    `${value} listings (${item.payload.percentage || 0}%)`,
                    entry => item.payload.name || name
                  ]}
                />
              </PieChart>
            </ResponsiveContainer>

            {/* Donut Center Count */}
            <div className="ad-donut-center">
              <div className="ad-donut-num">{Number(stats?.totalListings ?? 0).toLocaleString('en-IN')}</div>
              <div className="ad-donut-sub">Total Listings</div>
            </div>
          </div>

          {/* Categories Legend */}
          <div className="ad-cat-legend">
            {categoryData.slice(0, 4).map((cat, idx) => (
              <div key={idx} className="ad-legend-item">
                <div className="ad-legend-left">
                  <span className="ad-legend-dot" style={{ background: CATEGORY_COLORS[idx % CATEGORY_COLORS.length] }} />
                  <span className="ad-legend-label">{cat.name}</span>
                </div>
                <span className="ad-legend-val">{cat.percentage || 0}%</span>
              </div>
            ))}
          </div>
        </div>

        {/* Marketplace Promotional Card */}
        <div className="ad-promo-card ad-promo-col">
          <div>
            <h3 className="ad-promo-title">Build a Sustainable Future</h3>
            <p className="ad-promo-sub">
              Turn your scrap into value with ScrapBid!
            </p>
          </div>

          <Link to="/admin/listings" className="ad-promo-btn">
            Explore Marketplace <ArrowRight size={15} />
          </Link>

          {/* Green Recycling Bin Art SVG */}
          <svg className="ad-promo-bin-art" viewBox="0 0 140 140" fill="none">
            <defs>
              <linearGradient id="binBodyGrad" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#15803D" />
                <stop offset="50%" stopColor="#16A34A" />
                <stop offset="100%" stopColor="#047857" />
              </linearGradient>
              <linearGradient id="binLidGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#22C55E" />
                <stop offset="100%" stopColor="#15803D" />
              </linearGradient>
            </defs>
            {/* Scrap material overflowing the bin */}
            <g transform="translate(38, 25)">
              <rect x="5" y="10" width="45" height="10" rx="2" transform="rotate(-15 5 10)" fill="#71717A" />
              <rect x="15" y="5" width="40" height="8" rx="2" transform="rotate(18 15 5)" fill="#D97706" />
              <circle cx="28" cy="12" r="7" fill="#94A3B8" />
              <circle cx="48" cy="18" r="5" fill="#CBD5E1" />
            </g>
            {/* Lid */}
            <path d="M28 50 L112 50 L106 42 L34 42 Z" fill="url(#binLidGrad)" filter="drop-shadow(0 3px 5px rgba(0,0,0,0.15))" />
            <rect x="56" y="38" width="28" height="5" rx="2" fill="#14532D" />
            {/* Bin Body (Tapered) */}
            <path d="M34 52 L42 122 L98 122 L106 52 Z" fill="url(#binBodyGrad)" />
            {/* Ribs on the bin */}
            <line x1="52" y1="60" x2="56" y2="114" stroke="#14532D" strokeWidth="2.5" strokeLinecap="round" />
            <line x1="70" y1="60" x2="70" y2="114" stroke="#14532D" strokeWidth="2.5" strokeLinecap="round" />
            <line x1="88" y1="60" x2="84" y2="114" stroke="#14532D" strokeWidth="2.5" strokeLinecap="round" />
            {/* White recycling logo on the front */}
            <g transform="translate(60, 78) scale(0.24)">
              <path d="M42 12 L50 26 L42 40 L34 40 L26 26 Z" fill="#FFFFFF" opacity="0.9" />
              <path d="M58 35 L72 35 L64 50 L56 50 L48 35 Z" fill="#FFFFFF" opacity="0.9" />
              <path d="M26 35 L34 50 L26 65 L18 65 L10 50 Z" fill="#FFFFFF" opacity="0.9" />
            </g>
            {/* Wheels */}
            <circle cx="40" cy="122" r="7" fill="#18181B" stroke="#52525B" strokeWidth="2" />
            <circle cx="100" cy="122" r="7" fill="#18181B" stroke="#52525B" strokeWidth="2" />
          </svg>
        </div>
      </div>

      {/* ─── 4. BOTTOM SECTION: Users Management Table ─── */}
      <div className="ad-users-card">
        <div className="ad-users-header">
          <div className="ad-users-title-group">
            <div className="ad-users-icon-pill">
              <Users size={18} />
            </div>
            <h3 className="ad-users-title">Users Management</h3>
          </div>

          <div className="ad-users-controls">
            {/* Search input */}
            <div className="ad-users-search">
              <Search size={15} color="var(--text-muted)" />
              <input
                type="text"
                placeholder="Search users..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, color: 'var(--text-muted)' }}
                  onClick={() => setSearchQuery('')}
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Role dropdown filter */}
            <select
              className="ad-role-select"
              value={roleFilter}
              onChange={e => setRoleFilter(e.target.value)}
            >
              <option value="ALL">All Roles</option>
              <option value="BUYER">Buyer</option>
              <option value="SELLER">Seller</option>
              <option value="ADMIN">Admin</option>
            </select>

            {/* Export CSV button */}
            <button className="ad-export-btn" onClick={handleExportCSV}>
              <Download size={15} />
              Export
            </button>
          </div>
        </div>

        {/* Table Container */}
        <div className="ad-table-wrap">
          <table className="ad-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Business</th>
                <th>Verification Status</th>
                <th>Registered On</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredUsers.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '36px 16px', color: 'var(--text-muted)' }}>
                    No users found matching your criteria.
                  </td>
                </tr>
              ) : (
                filteredUsers.slice(0, 15).map(u => {
                  const initial = u.name ? u.name.charAt(0).toUpperCase() : 'U'
                  const roleCls = (u.role || 'buyer').toLowerCase()
                  const status = (u.verificationStatus || 'none').toLowerCase()
                  const isSuspended = u.isActive === false

                  return (
                    <tr key={u._id} className="ad-table-row">
                      {/* Name & Avatar */}
                      <td>
                        <div className="ad-user-name-cell">
                          <div className="ad-avatar-circle">
                            {u.avatar && getImageUrl(u.avatar) ? (
                              <img
                                src={getImageUrl(u.avatar)}
                                alt={u.name}
                                className="ad-avatar-img"
                                onError={(e) => { e.currentTarget.style.display = 'none' }}
                              />
                            ) : (
                              initial
                            )}
                          </div>
                          <div>
                            <div style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                              {u.name || 'User'}
                            </div>
                            {isSuspended && (
                              <span style={{ fontSize: '0.7rem', color: '#DC2626', fontWeight: 600 }}>
                                (Suspended)
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Email */}
                      <td style={{ color: 'var(--text-secondary)' }}>
                        {u.email}
                      </td>

                      {/* Role */}
                      <td>
                        <span className={`ad-role-badge ${roleCls}`}>
                          {u.role ? u.role.toUpperCase() : 'BUYER'}
                        </span>
                      </td>

                      {/* Business */}
                      <td style={{ color: 'var(--text-secondary)' }}>
                        {u.businessName || u.businessProfile?.businessName || '—'}
                      </td>

                      {/* Verification Status */}
                      <td>
                        {status === 'approved' && (
                          <span className="ad-status-badge approved">
                            <CheckCircle2 size={12} />
                            Approved
                          </span>
                        )}
                        {status === 'pending' && (
                          <span className="ad-status-badge pending">
                            <Clock size={12} />
                            Pending
                          </span>
                        )}
                        {status === 'rejected' && (
                          <span className="ad-status-badge rejected">
                            <XCircle size={12} />
                            Rejected
                          </span>
                        )}
                        {(status === 'none' || !['approved', 'pending', 'rejected'].includes(status)) && (
                          <span className="ad-status-badge none">
                            Unverified
                          </span>
                        )}
                      </td>

                      {/* Registered Date */}
                      <td style={{ color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                        {u.createdAt ? format(new Date(u.createdAt), 'dd MMM yyyy') : '—'}
                      </td>

                      {/* Actions */}
                      <td>
                        <div className="ad-actions-cell">
                          {/* View details */}
                          <button
                            className="ad-action-btn"
                            title="View user details"
                            onClick={() => setSelectedUser(u)}
                          >
                            <Eye size={13} />
                            View
                          </button>

                          {/* If pending verification: Review & Reject quick buttons */}
                          {status === 'pending' && (
                            <>
                              <button
                                className="ad-action-btn review"
                                title="Review and approve verification"
                                disabled={actionBusy === `approve_${u._id}`}
                                onClick={() => handleApproveVerification(u)}
                              >
                                <Check size={13} />
                                Review
                              </button>
                              <button
                                className="ad-action-btn reject"
                                title="Reject verification request"
                                onClick={() => {
                                  setRejectModalUser(u)
                                  setRejectReason('')
                                }}
                              >
                                <X size={13} />
                                Reject
                              </button>
                            </>
                          )}

                          {/* Suspend / Activate toggle (admins protected) */}
                          {u.role !== 'admin' && (
                            <button
                              className={`ad-action-btn ${isSuspended ? 'activate' : 'suspend'}`}
                              title={isSuspended ? 'Activate account' : 'Suspend account'}
                              disabled={actionBusy === `suspend_${u._id}`}
                              onClick={() => handleToggleSuspend(u)}
                            >
                              {isSuspended ? <Play size={13} /> : <Pause size={13} />}
                              {isSuspended ? 'Activate' : 'Suspend'}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ─── MODAL 1: VIEW USER DETAILS ─── */}
      {selectedUser && (
        <div className="ad-modal-overlay" onClick={() => setSelectedUser(null)}>
          <div className="ad-modal-card" onClick={e => e.stopPropagation()}>
            <div className="ad-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div className="ad-avatar-circle" style={{ width: 44, height: 44, fontSize: '1.1rem' }}>
                  {selectedUser.name ? selectedUser.name.charAt(0).toUpperCase() : 'U'}
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.2rem' }}>{selectedUser.name}</h3>
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>{selectedUser.email}</span>
                </div>
              </div>
              <button
                style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-muted)' }}
                onClick={() => setSelectedUser(null)}
              >
                <X size={20} />
              </button>
            </div>

            <div className="ad-modal-body">
              <div className="sb-resp-grid-2" style={{ gap: '12px 18px' }}>
                <div>
                  <span style={{ fontSize: '0.74rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>Role</span>
                  <div style={{ marginTop: 2 }}>
                    <span className={`ad-role-badge ${(selectedUser.role || 'buyer').toLowerCase()}`}>
                      {(selectedUser.role || 'buyer').toUpperCase()}
                    </span>
                  </div>
                </div>

                <div>
                  <span style={{ fontSize: '0.74rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>Status</span>
                  <div style={{ marginTop: 2, fontWeight: 700, color: selectedUser.isActive !== false ? '#16A34A' : '#DC2626' }}>
                    {selectedUser.isActive !== false ? 'Active' : 'Suspended'}
                  </div>
                </div>

                <div>
                  <span style={{ fontSize: '0.74rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>Business Name</span>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                    {selectedUser.businessName || selectedUser.businessProfile?.businessName || '—'}
                  </div>
                </div>

                <div>
                  <span style={{ fontSize: '0.74rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>Business Type</span>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                    {selectedUser.businessType || selectedUser.businessProfile?.businessType || 'General'}
                  </div>
                </div>

                <div>
                  <span style={{ fontSize: '0.74rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>Phone</span>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                    {selectedUser.phone || selectedUser.businessProfile?.phone || '—'}
                  </div>
                </div>

                <div>
                  <span style={{ fontSize: '0.74rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>GSTIN / Tax ID</span>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                    {selectedUser.gstNumber || selectedUser.businessProfile?.gstin || '—'}
                  </div>
                </div>

                <div>
                  <span style={{ fontSize: '0.74rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>Verification</span>
                  <div style={{ marginTop: 2 }}>
                    <span className={`ad-status-badge ${(selectedUser.verificationStatus || 'none').toLowerCase()}`}>
                      {(selectedUser.verificationStatus || 'unverified').toUpperCase()}
                    </span>
                  </div>
                </div>

                <div>
                  <span style={{ fontSize: '0.74rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>Registered On</span>
                  <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>
                    {selectedUser.createdAt ? format(new Date(selectedUser.createdAt), 'dd MMMM yyyy, hh:mm a') : '—'}
                  </div>
                </div>
              </div>

              {selectedUser.address && (
                <div style={{ marginTop: 8 }}>
                  <span style={{ fontSize: '0.74rem', textTransform: 'uppercase', color: 'var(--text-muted)', fontWeight: 700 }}>Address</span>
                  <div style={{ fontWeight: 500, color: 'var(--text-secondary)', marginTop: 2 }}>
                    {selectedUser.address}
                  </div>
                </div>
              )}
            </div>

            <div className="ad-modal-footer">
              <button
                className="ad-action-btn"
                onClick={() => setSelectedUser(null)}
              >
                Close
              </button>
              {selectedUser.role !== 'admin' && (
                <button
                  className={`ad-action-btn ${selectedUser.isActive !== false ? 'suspend' : 'activate'}`}
                  onClick={() => {
                    handleToggleSuspend(selectedUser)
                    setSelectedUser(null)
                  }}
                >
                  {selectedUser.isActive !== false ? 'Suspend User' : 'Activate User'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL 2: REJECT VERIFICATION REASON ─── */}
      {rejectModalUser && (
        <div className="ad-modal-overlay" onClick={() => setRejectModalUser(null)}>
          <div className="ad-modal-card" onClick={e => e.stopPropagation()}>
            <div className="ad-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <AlertCircle size={20} color="#DC2626" />
                <h3 style={{ margin: 0, fontSize: '1.15rem', color: '#DC2626' }}>
                  Reject Verification
                </h3>
              </div>
              <button
                style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--text-muted)' }}
                onClick={() => setRejectModalUser(null)}
              >
                <X size={20} />
              </button>
            </div>

            <div className="ad-modal-body">
              <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
                Please state the specific reason for rejecting the business verification request for{' '}
                <strong>{rejectModalUser.name}</strong> ({rejectModalUser.businessName || 'Business'}).
                This explanation will be sent to the user.
              </p>

              <textarea
                rows={4}
                style={{
                  width: '100%',
                  borderRadius: 10,
                  border: '1px solid var(--border-medium)',
                  padding: '10px 12px',
                  background: 'var(--bg-secondary)',
                  color: 'var(--text-primary)',
                  fontSize: '0.88rem',
                  resize: 'vertical',
                  outline: 'none',
                  fontFamily: 'inherit',
                }}
                placeholder="e.g., GST registration certificate is unreadable or expired. Please upload a clear copy."
                value={rejectReason}
                onChange={e => setRejectReason(e.target.value)}
              />
            </div>

            <div className="ad-modal-footer">
              <button
                className="ad-action-btn"
                onClick={() => setRejectModalUser(null)}
              >
                Cancel
              </button>
              <button
                className="ad-action-btn reject"
                disabled={!rejectReason.trim() || actionBusy === `reject_${rejectModalUser._id}`}
                onClick={handleSubmitReject}
              >
                Confirm Rejection
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
