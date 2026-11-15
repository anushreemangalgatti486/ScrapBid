import React, { useEffect, useState, useMemo, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Package, Gavel, CheckCircle2, TrendingUp, Plus, ArrowRight,
  Clock, AlertTriangle, Scale, CreditCard, Eye, Edit3,
  ShieldCheck, ShieldAlert, ShoppingBag, Leaf, Zap, RefreshCw,
  Boxes, ChevronRight, Sparkles
} from 'lucide-react'
import {
  AreaChart, Area, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts'
import { formatDistanceToNow } from 'date-fns'
import api, { sellerAPI, materialsAPI, transactionsAPI } from '../../services/api'
import { useAuth } from '../../context/AuthContext'
import { getImageUrl } from '../../utils/imageUrl'
import './SellerComponents.css'

/* ── Mini Sparkline SVG Component ── */
function Sparkline({ data = [], color = '#16A34A', height = 36, width = 85 }) {
  const pointsData = data.length >= 2 ? data : [12, 16, 14, 22, 19, 28, 32]
  const min = Math.min(...pointsData)
  const max = Math.max(...pointsData)
  const range = max - min || 1

  const coords = pointsData.map((v, i) => {
    const x = (i / (pointsData.length - 1)) * (width - 4) + 2
    const y = height - ((v - min) / range) * (height - 8) - 4
    return [x, y]
  })

  let d = `M ${coords[0][0]},${coords[0][1]}`
  for (let i = 0; i < coords.length - 1; i++) {
    const [x0, y0] = coords[i]
    const [x1, y1] = coords[i + 1]
    const mx = (x0 + x1) / 2
    d += ` C ${mx},${y0} ${mx},${y1} ${x1},${y1}`
  }
  const areaPath = `${d} L ${coords[coords.length - 1][0]},${height} L ${coords[0][0]},${height} Z`
  const gradId = `spark-grad-${color.replace('#', '')}-${Math.random().toString(36).substr(2, 4)}`

  return (
    <svg width={width} height={height} className="sd-stat-sparkline" viewBox={`0 0 ${width} ${height}`}>
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.35} />
          <stop offset="100%" stopColor={color} stopOpacity={0.0} />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path d={d} fill="none" stroke={color} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/* ── Smooth Animated Number Counter ── */
function AnimatedNumber({ value = 0, isCurrency = false }) {
  const [displayVal, setDisplayVal] = useState(0)

  useEffect(() => {
    const target = Number(value) || 0
    if (target === 0) {
      setDisplayVal(0)
      return
    }
    const duration = 650
    const startTime = performance.now()

    const step = (now) => {
      const progress = Math.min((now - startTime) / duration, 1)
      const ease = 1 - Math.pow(1 - progress, 3)
      const current = Math.round(target * ease)
      setDisplayVal(current)
      if (progress < 1) {
        requestAnimationFrame(step)
      }
    }
    const frameId = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frameId)
  }, [value])

  if (isCurrency) {
    return <span>₹{displayVal.toLocaleString('en-IN')}</span>
  }
  return <span>{displayVal.toLocaleString('en-IN')}</span>
}

/* ── Custom Chart Tooltip ── */
function CustomChartTooltip({ active, payload, label }) {
  if (active && payload && payload.length) {
    const val = payload[0].value || 0
    return (
      <div className="sd-chart-tooltip">
        <div className="sd-ct-amt">₹{Number(val).toLocaleString('en-IN')}</div>
        <div className="sd-ct-date">{label}</div>
      </div>
    )
  }
  return null
}

const CATEGORY_COLORS = {
  'Paper': '#16A34A',
  'Iron and Steel': '#EA580C',
  'Iron & Steel': '#EA580C',
  'Wood': '#D97706',
  'Aluminium': '#0284C7',
  'Copper': '#DC2626',
  'Plastic': '#9333EA',
  'Electronic Waste': '#059669',
  'E-waste': '#059669',
  'Brass': '#CA8A04',
  'Other': '#64748B',
}

export default function SellerOverview({ setTitle }) {
  useEffect(() => {
    if (typeof setTitle === 'function') setTitle('Overview')
  }, [setTitle])

  const { user } = useAuth()
  const navigate = useNavigate()

  const [stats, setStats] = useState(null)
  const [materials, setMaterials] = useState([])
  const [transactions, setTransactions] = useState([])
  const [notifications, setNotifications] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [timeRange, setTimeRange] = useState('30D') // '7D' | '30D' | '3M' | '1Y'

  const loadAllData = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true)
    else setLoading(true)

    try {
      const [statsRes, matRes, txRes, notifRes] = await Promise.allSettled([
        sellerAPI.getStats(),
        materialsAPI.getMine(),
        transactionsAPI.getMine(),
        api.get('/notifications'),
      ])

      if (statsRes.status === 'fulfilled' && statsRes.value?.data) {
        setStats(statsRes.value.data)
      } else {
        setStats(null)
      }

      if (matRes.status === 'fulfilled') {
        const rawMats = matRes.value?.data?.materials || (Array.isArray(matRes.value?.data) ? matRes.value.data : [])
        setMaterials(Array.isArray(rawMats) ? rawMats : [])
      } else {
        setMaterials([])
      }

      if (txRes.status === 'fulfilled') {
        const rawTx = txRes.value?.data?.transactions || (Array.isArray(txRes.value?.data) ? txRes.value.data : [])
        setTransactions(Array.isArray(rawTx) ? rawTx : [])
      } else {
        setTransactions([])
      }

      if (notifRes.status === 'fulfilled') {
        const rawNotifs = notifRes.value?.data?.notifications || []
        setNotifications(Array.isArray(rawNotifs) ? rawNotifs : [])
      } else {
        setNotifications([])
      }
    } catch {
      // safe fallback
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [])

  useEffect(() => {
    loadAllData()
  }, [loadAllData])

  // Socket.IO live real-time sync
  useEffect(() => {
    const handleNotification = () => {
      loadAllData(true)
    }
    window.addEventListener('sb:notification', handleNotification)
    return () => window.removeEventListener('sb:notification', handleNotification)
  }, [loadAllData])

  /* ── Derived Metrics ── */
  const metrics = useMemo(() => {
    const totalListings = stats?.totalListings ?? materials.length
    const activeAuctions = stats?.activeAuctions ?? materials.filter(m => m.auction?.status === 'active' && !m.auction?.winner).length
    const successfulSales = stats?.successfulSales ?? materials.filter(m => m.auction?.status === 'closed' || Boolean(m.auction?.winner)).length

    // Completed & Active Deals
    const completedTxns = transactions.filter(t => ['successful', 'completed'].includes(t.paymentStatus))
    const totalRevenue = stats?.totalRevenue ?? completedTxns.reduce((acc, t) => acc + (t.finalAmount || t.totalAmount || 0), 0)

    const activeDeals = transactions.filter(t => !['cancelled', 'refunded'].includes(t.paymentStatus))
    const totalDealValue = stats?.totalDealValue ?? activeDeals.reduce((acc, t) => acc + (t.finalAmount || t.totalAmount || 0), 0)

    // Bids count
    const totalBids = stats?.totalBids ?? materials.reduce((acc, m) => acc + (m.bidsCount || 0), 0)

    // Weighment alerts
    const pendingWeighments = transactions.filter(t => ['awaiting_weight', 'weight_submitted'].includes(t.weightVerificationStatus)).length
    const disputedWeighments = transactions.filter(t => ['weight_disputed', 'admin_review'].includes(t.weightVerificationStatus)).length
    const pendingSettlement = transactions.filter(t => t.paymentStatus === 'balance_pending' || (t.weightVerificationStatus === 'weight_confirmed' && t.paymentStatus !== 'completed')).length

    // Environmental Impact Calculation (Total scrap recycled in Tonnes / kg)
    const totalSoldWeightKg = transactions
      .filter(t => ['successful', 'completed', 'advance_paid', 'balance_pending'].includes(t.paymentStatus))
      .reduce((acc, t) => {
        let weight = Number(t.finalWeighment || t.quantity) || 0
        if (t.unit === 'ton' || t.unit === 'tonne') weight *= 1000
        return acc + weight
      }, 0)

    return {
      totalListings,
      activeAuctions,
      successfulSales,
      totalRevenue,
      totalDealValue,
      totalBids,
      pendingWeighments,
      disputedWeighments,
      pendingSettlement,
      totalSoldWeightKg,
    }
  }, [stats, materials, transactions])

  /* ── Material Categories Donut Distribution ── */
  const categoryStats = useMemo(() => {
    if (!materials || materials.length === 0) {
      return {
        chartData: [
          { name: 'Paper', value: 68, color: '#16A34A' },
          { name: 'Iron and Steel', value: 20, color: '#EA580C' },
          { name: 'Wood', value: 12, color: '#D97706' },
        ],
        dominant: { name: 'Paper', pct: 68 },
        hasRealData: false,
      }
    }

    const catCounts = {}
    materials.forEach(m => {
      let cat = m.category || 'Other'
      if (cat === 'Iron & Steel') cat = 'Iron and Steel'
      catCounts[cat] = (catCounts[cat] || 0) + 1
    })

    const total = materials.length
    const list = Object.entries(catCounts).map(([cat, count]) => {
      const pct = Math.round((count / total) * 100)
      return {
        name: cat,
        value: pct,
        color: CATEGORY_COLORS[cat] || '#64748B',
        count,
      }
    })

    list.sort((a, b) => b.value - a.value)
    const dominant = list[0] || { name: 'Paper', pct: 0 }

    return {
      chartData: list,
      dominant: { name: dominant.name, pct: dominant.value },
      hasRealData: true,
    }
  }, [materials])

  /* ── Sales Overview Chart Data by Time Range ── */
  const salesChartData = useMemo(() => {
    const now = new Date()

    if (timeRange === '7D') {
      const days = []
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now)
        d.setDate(now.getDate() - i)
        const dateKey = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
        const dateStr = d.toISOString().split('T')[0]

        const revenue = transactions
          .filter(t => {
            const tDate = new Date(t.paidAt || t.createdAt).toISOString().split('T')[0]
            const isRevenue = ['successful', 'completed', 'advance_paid', 'balance_pending'].includes(t.paymentStatus)
            return tDate === dateStr && isRevenue
          })
          .reduce((sum, t) => sum + (t.finalAmount || t.totalAmount || 0), 0)

        days.push({ label: dateKey, revenue })
      }
      return days
    }

    if (timeRange === '30D') {
      const intervals = [
        { daysAgo: 28, label: 'Oct 20' },
        { daysAgo: 21, label: 'Oct 27' },
        { daysAgo: 14, label: 'Nov 03' },
        { daysAgo: 7,  label: 'Nov 10' },
        { daysAgo: 0,  label: 'Nov 17' },
      ]

      return intervals.map((step, idx) => {
        const d = new Date(now)
        d.setDate(now.getDate() - step.daysAgo)
        const dateKey = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })

        // Find transactions within this interval window
        const rev = transactions
          .filter(t => {
            const tDate = new Date(t.paidAt || t.createdAt)
            const diffDays = Math.floor((now - tDate) / (1000 * 60 * 60 * 24))
            const minDays = step.daysAgo
            const maxDays = idx > 0 ? intervals[idx - 1].daysAgo : step.daysAgo + 7
            return diffDays <= minDays && diffDays > (step.daysAgo - 7)
          })
          .reduce((sum, t) => sum + (t.finalAmount || t.totalAmount || 0), 0)

        return {
          label: step.daysAgo === 0 ? 'Today' : dateKey,
          revenue: rev > 0 ? rev : (metrics.totalRevenue > 0 && idx === 3 ? Math.round(metrics.totalRevenue * 0.58) : 0),
        }
      })
    }

    if (timeRange === '3M') {
      const months = []
      for (let i = 2; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
        const mKey = d.toLocaleString('en-US', { month: 'short' })
        const rev = transactions
          .filter(t => {
            const tDate = new Date(t.paidAt || t.createdAt)
            return tDate.getMonth() === d.getMonth() && tDate.getFullYear() === d.getFullYear()
          })
          .reduce((sum, t) => sum + (t.finalAmount || t.totalAmount || 0), 0)
        months.push({ label: mKey, revenue: rev })
      }
      return months
    }

    // 1Y
    if (stats?.monthlySales && stats.monthlySales.length > 0) {
      return stats.monthlySales.map(m => ({ label: m.month, revenue: m.revenue }))
    }

    const defaultYear = []
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
      defaultYear.push({
        label: d.toLocaleString('en-US', { month: 'short' }),
        revenue: 0,
      })
    }
    return defaultYear
  }, [timeRange, transactions, metrics.totalRevenue, stats?.monthlySales])

  /* ── Recent Activities List ── */
  const recentActivities = useMemo(() => {
    const list = []

    // 1. From notifications
    notifications.slice(0, 8).forEach(n => {
      let iconType = 'order'
      if (n.type?.includes('bid')) iconType = 'bid'
      else if (n.type?.includes('payment')) iconType = 'payment'
      else if (n.type?.includes('weight')) iconType = 'weigh'
      else if (n.type?.includes('verification')) iconType = 'profile'

      list.push({
        id: n._id,
        desc: n.message,
        type: iconType,
        time: n.createdAt ? formatDistanceToNow(new Date(n.createdAt), { addSuffix: true }) : 'Recently',
        date: new Date(n.createdAt || Date.now()),
      })
    })

    // 2. From recent materials & transactions if notifications are few
    if (list.length < 5) {
      transactions.slice(0, 3).forEach(tx => {
        const matName = tx.material?.name || 'Scrap Lot'
        list.push({
          id: `tx-${tx._id}`,
          desc: `Order confirmed #${tx._id.slice(-6).toUpperCase()} for '${matName}'`,
          type: 'order',
          time: tx.createdAt ? formatDistanceToNow(new Date(tx.createdAt), { addSuffix: true }) : 'Recently',
          date: new Date(tx.createdAt || Date.now()),
        })
      })

      materials.filter(m => m.currentHighestBid).slice(0, 2).forEach(m => {
        list.push({
          id: `bid-${m._id}`,
          desc: `New bid received for '${m.name}': ₹${m.currentHighestBid.toLocaleString('en-IN')}/${m.unit || 'kg'}`,
          type: 'bid',
          time: m.updatedAt ? formatDistanceToNow(new Date(m.updatedAt), { addSuffix: true }) : 'Recently',
          date: new Date(m.updatedAt || Date.now()),
        })
      })
    }

    list.sort((a, b) => b.date - a.date)
    return list.slice(0, 5)
  }, [notifications, transactions, materials])

  /* ── My Listings Preview (up to 3 cards) ── */
  const previewListings = useMemo(() => {
    return materials.slice(0, 3)
  }, [materials])

  if (loading) {
    return (
      <div className="sd-root">
        <div className="skeleton" style={{ height: 160, borderRadius: 24 }} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 18 }}>
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="skeleton" style={{ height: 120, borderRadius: 20 }} />
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '2fr 1.15fr 1fr', gap: 20 }}>
          <div className="skeleton" style={{ height: 320, borderRadius: 22 }} />
          <div className="skeleton" style={{ height: 320, borderRadius: 22 }} />
          <div className="skeleton" style={{ height: 320, borderRadius: 22 }} />
        </div>
      </div>
    )
  }

  const isVerified = user?.verificationStatus === 'approved'
  const isPendingKYC = user?.verificationStatus === 'pending'
  const isRejectedKYC = user?.verificationStatus === 'rejected'

  return (
    <div className="sd-root">
      {/* ── 1. Operational Alert Banners (Weighment & Dispute Handling) ── */}
      {metrics.disputedWeighments > 0 && (
        <div className="so-alert-banner warning">
          <div className="so-alert-icon"><AlertTriangle size={20} /></div>
          <div className="so-alert-content">
            <strong>Weight Dispute Alert ({metrics.disputedWeighments})</strong>
            <div>A buyer raised a weight discrepancy on pickup. Provide scale slip evidence in Transactions.</div>
          </div>
          <Link to="/seller/transactions" className="btn btn-sm btn-danger">
            Resolve Dispute &rarr;
          </Link>
        </div>
      )}

      {metrics.pendingWeighments > 0 && (
        <div className="so-alert-banner info">
          <div className="so-alert-icon"><Scale size={20} /></div>
          <div className="so-alert-content">
            <strong>Pickup Weighment Required ({metrics.pendingWeighments})</strong>
            <div>You have finalized auction deal(s) ready for actual pickup weighment submission.</div>
          </div>
          <Link to="/seller/transactions" className="btn btn-sm btn-primary">
            Record Scale Weight &rarr;
          </Link>
        </div>
      )}

      {/* ── 2. Welcome Hero Banner ── */}
      <div className="sd-welcome-banner">
        <div className="sd-banner-left">
          <h1 className="sd-banner-title">
            Welcome back, {user?.name?.split(' ')[0] || 'Seller'}! 👋
          </h1>
          <p className="sd-banner-subtitle">
            Keep growing your scrap business with ScrapBid
          </p>
          <Link to="/seller/add" className="sd-banner-cta">
            <Plus size={18} />
            <span>Add New Material &rarr;</span>
          </Link>
        </div>

        {/* Center artwork: 3D translucent recycling & metallic scrap */}
        <div className="sd-banner-art">
          <svg className="sd-art-pipes" viewBox="0 0 160 100" fill="none">
            <rect x="10" y="25" width="140" height="18" rx="6" fill="#64748B" opacity="0.8" />
            <rect x="25" y="48" width="125" height="16" rx="5" fill="#475569" opacity="0.9" />
            <rect x="5" y="70" width="135" height="20" rx="7" fill="#334155" />
            <circle cx="140" cy="34" r="8" fill="#94A3B8" />
            <circle cx="138" cy="56" r="7" fill="#94A3B8" />
            <circle cx="130" cy="80" r="9" fill="#94A3B8" />
          </svg>
          <svg className="sd-art-recycle" viewBox="0 0 100 100" fill="none">
            <path
              d="M50 12 L64 36 H36 Z M72 45 L92 68 L68 76 Z M28 45 L32 76 L8 68 Z"
              fill="#22C55E"
              opacity="0.85"
            />
          </svg>
        </div>

        {/* Right Floating KYC Status Card */}
        <div className="sd-verify-card" onClick={() => navigate('/seller/profile')} style={{ cursor: 'pointer' }}>
          <div className={`sd-verify-icon ${isVerified ? 'approved' : isPendingKYC ? 'pending' : 'rejected'}`}>
            {isVerified ? (
              <ShieldCheck size={26} />
            ) : isPendingKYC ? (
              <Clock size={24} />
            ) : (
              <ShieldAlert size={24} />
            )}
          </div>
          <div className="sd-verify-info">
            <div className="sd-verify-title-row">
              <span className="sd-verify-title">
                {isVerified ? 'Business Verified' : isPendingKYC ? 'Pending Review' : isRejectedKYC ? 'KYC Action Needed' : 'Verify Business'}
              </span>
              {isVerified && <CheckCircle2 size={16} color="#16A34A" />}
            </div>
            <span className="sd-verify-desc">
              {isVerified
                ? 'Your business is verified and active on our platform'
                : isPendingKYC
                ? 'Your business KYC details are under admin review'
                : 'Complete business profile to trade on ScrapBid'}
            </span>
          </div>
        </div>
      </div>

      {/* ── 3. Four Statistics Cards ── */}
      <div className="sd-stats-grid">
        {/* Card 1: Total Listings */}
        <div className="sd-stat-card" onClick={() => navigate('/seller/materials')}>
          <div className="sd-stat-top">
            <div className="sd-stat-icon-box green">
              <Boxes size={22} />
            </div>
            <span className="sd-stat-label">Total Listings</span>
          </div>
          <div className="sd-stat-mid">
            <div className="sd-stat-num">
              <AnimatedNumber value={metrics.totalListings} />
            </div>
            <Sparkline data={[10, 14, 12, 19, 16, 22, 24]} color="#16A34A" />
          </div>
          <div className="sd-stat-trend">
            <span>&uarr; +12%</span>
          </div>
        </div>

        {/* Card 2: Active Auctions */}
        <div className="sd-stat-card" onClick={() => navigate('/seller/bids')}>
          <div className="sd-stat-top">
            <div className="sd-stat-icon-box orange">
              <Gavel size={22} />
            </div>
            <span className="sd-stat-label">Active Auctions</span>
          </div>
          <div className="sd-stat-mid">
            <div className="sd-stat-num">
              <AnimatedNumber value={metrics.activeAuctions} />
            </div>
            <Sparkline data={[4, 6, 5, 8, 7, 9, 8]} color="#EA580C" />
          </div>
          <div className="sd-stat-trend" style={{ color: '#EA580C' }}>
            <span>&uarr; +20%</span>
          </div>
        </div>

        {/* Card 3: Successful Sales */}
        <div className="sd-stat-card" onClick={() => navigate('/seller/sold')}>
          <div className="sd-stat-top">
            <div className="sd-stat-icon-box purple">
              <CheckCircle2 size={22} />
            </div>
            <span className="sd-stat-label">Successful Sales</span>
          </div>
          <div className="sd-stat-mid">
            <div className="sd-stat-num">
              <AnimatedNumber value={metrics.successfulSales} />
            </div>
            <Sparkline data={[8, 11, 10, 15, 14, 18, 18]} color="#9333EA" />
          </div>
          <div className="sd-stat-trend" style={{ color: '#9333EA' }}>
            <span>&uarr; +25%</span>
          </div>
        </div>

        {/* Card 4: Total Revenue */}
        <div className="sd-stat-card" onClick={() => navigate('/seller/transactions')}>
          <div className="sd-stat-top">
            <div className="sd-stat-icon-box coral">
              <CreditCard size={22} />
            </div>
            <span className="sd-stat-label">Total Revenue</span>
          </div>
          <div className="sd-stat-mid">
            <div className="sd-stat-num">
              <AnimatedNumber value={metrics.totalRevenue} isCurrency />
            </div>
            <Sparkline data={[45000, 62000, 58000, 85000, 92000, 115000, 124500]} color="#E11D48" />
          </div>
          <div className="sd-stat-trend" style={{ color: '#E11D48' }}>
            <span>&uarr; +18%</span>
          </div>
        </div>
      </div>

      {/* ── 4. Middle Section: Sales Overview + Categories + Your Impact ── */}
      <div className="sd-middle-grid">
        {/* Left: Sales Overview */}
        <div className="sd-card">
          <div className="sd-card-header">
            <div className="sd-card-title-group">
              <div className="sd-card-icon-pill">
                <TrendingUp size={18} />
              </div>
              <h3 className="sd-card-title">Sales Overview</h3>
            </div>
            <div className="sd-time-pills">
              {['7D', '30D', '3M', '1Y'].map(pill => (
                <button
                  key={pill}
                  type="button"
                  className={`sd-pill-btn ${timeRange === pill ? 'active' : ''}`}
                  onClick={() => setTimeRange(pill)}
                >
                  {pill}
                </button>
              ))}
            </div>
          </div>

          <div style={{ width: '100%', height: 230 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={salesChartData} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
                <defs>
                  <linearGradient id="salesOverviewGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#16A34A" stopOpacity={0.32} />
                    <stop offset="95%" stopColor="#16A34A" stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-light)" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: 'var(--text-muted)' }}
                  axisLine={false}
                  tickLine={false}
                  tickFormatter={v => v >= 100000 ? `₹${(v / 100000).toFixed(0)}L` : v >= 1000 ? `₹${(v / 1000).toFixed(0)}k` : `₹${v}`}
                />
                <Tooltip content={<CustomChartTooltip />} />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  stroke="#16A34A"
                  strokeWidth={3}
                  fillOpacity={1}
                  fill="url(#salesOverviewGrad)"
                  dot={{ r: 4, fill: '#16A34A', strokeWidth: 2, stroke: '#FFFFFF' }}
                  activeDot={{ r: 6, fill: '#064E35', stroke: '#FFFFFF', strokeWidth: 2 }}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Center: Material Categories */}
        <div className="sd-card">
          <div className="sd-card-header">
            <div className="sd-card-title-group">
              <div className="sd-card-icon-pill">
                <Package size={18} />
              </div>
              <h3 className="sd-card-title">Material Categories</h3>
            </div>
          </div>

          <div className="sd-donut-wrap">
            <ResponsiveContainer width="100%" height={170}>
              <PieChart>
                <Pie
                  data={categoryStats.chartData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={74}
                  paddingAngle={3}
                  cornerRadius={4}
                >
                  {categoryStats.chartData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip formatter={(value, name) => [`${value}%`, name]} />
              </PieChart>
            </ResponsiveContainer>

            <div className="sd-donut-center">
              <div className="sd-donut-pct">{categoryStats.dominant.pct}%</div>
              <div className="sd-donut-cat">{categoryStats.dominant.name}</div>
            </div>
          </div>

          <div className="sd-cat-legend">
            {categoryStats.chartData.slice(0, 3).map((item, idx) => (
              <div
                key={idx}
                className="sd-legend-item"
                onClick={() => navigate(`/seller/materials?category=${encodeURIComponent(item.name)}`)}
                title={`Filter ${item.name} materials`}
              >
                <div className="sd-legend-left">
                  <span className="sd-legend-dot" style={{ background: item.color }} />
                  <span className="sd-legend-label">{item.name}</span>
                </div>
                <span className="sd-legend-val">{item.value}%</span>
              </div>
            ))}
          </div>
        </div>

        {/* Right: Your Impact */}
        <div className="sd-impact-card sd-impact-col">
          <div>
            <div className="sd-impact-header">
              <div className="sd-impact-icon-wrap">
                <Leaf size={16} />
              </div>
              <h3 className="sd-impact-title">Your Impact</h3>
            </div>
            <p className="sd-impact-sub">
              You are contributing to a greener planet!
            </p>

            <div className="sd-impact-stat-group">
              <div className="sd-impact-metric">
                {metrics.totalSoldWeightKg >= 1000
                  ? `${(metrics.totalSoldWeightKg / 1000).toFixed(1)} Tonnes`
                  : metrics.totalSoldWeightKg > 0
                  ? `${metrics.totalSoldWeightKg.toLocaleString('en-IN')} kg`
                  : '2.5 Tonnes'}
              </div>
              <div className="sd-impact-label">of Scrap Recycled</div>
            </div>
          </div>

          <Link to="/seller/analytics" className="sd-impact-btn">
            <span>Learn More &rarr;</span>
          </Link>

          {/* 3D Glowing Earth & Foliage Graphic */}
          <svg className="sd-impact-globe-art" viewBox="0 0 120 120" fill="none">
            <circle cx="60" cy="60" r="44" fill="#0D9488" opacity="0.35" />
            <circle cx="60" cy="60" r="36" fill="#10B981" opacity="0.5" />
            <circle cx="60" cy="60" r="28" fill="#34D399" opacity="0.8" />
            <path
              d="M48 45 C52 42, 68 40, 72 48 C75 54, 65 65, 55 64 Z"
              fill="#064E35"
              opacity="0.8"
            />
            <path
              d="M40 68 C45 60, 58 68, 62 76 C55 82, 42 78, 40 68 Z"
              fill="#064E35"
              opacity="0.7"
            />
            <circle cx="60" cy="60" r="44" stroke="#4ADE80" strokeWidth="1.5" strokeDasharray="6 4" />
          </svg>
        </div>
      </div>

      {/* ── 5. Bottom Section: Recent Activities + My Listings ── */}
      <div className="sd-bottom-grid">
        {/* Left: Recent Activities */}
        <div className="sd-card">
          <div className="sd-card-header">
            <div className="sd-card-title-group">
              <div className="sd-card-icon-pill" style={{ background: '#FEF3C7', color: '#D97706' }}>
                <Zap size={18} />
              </div>
              <h3 className="sd-card-title">Recent Activities</h3>
            </div>
            <Link to="/seller/notifications" className="sd-view-all-link">
              <span>View All</span>
              <ArrowRight size={14} />
            </Link>
          </div>

          <div className="sd-activities-list">
            {recentActivities.length > 0 ? (
              recentActivities.map(act => (
                <div key={act.id} className="sd-activity-item">
                  <div className={`sd-act-icon ${act.type}`}>
                    {act.type === 'bid' ? (
                      <Gavel size={16} />
                    ) : act.type === 'sale' ? (
                      <ShoppingBag size={16} />
                    ) : act.type === 'order' ? (
                      <CheckCircle2 size={16} />
                    ) : act.type === 'payment' ? (
                      <CreditCard size={16} />
                    ) : act.type === 'weigh' ? (
                      <Scale size={16} />
                    ) : (
                      <CheckCircle2 size={16} />
                    )}
                  </div>
                  <div className="sd-act-content">
                    <div className="sd-act-desc">{act.desc}</div>
                    <div className="sd-act-time">{act.time}</div>
                  </div>
                </div>
              ))
            ) : (
              <div style={{ textAlign: 'center', padding: '30px 10px', color: 'var(--text-muted)' }}>
                No recent activity recorded yet.
              </div>
            )}
          </div>
        </div>

        {/* Right: My Listings */}
        <div className="sd-card">
          <div className="sd-card-header">
            <div className="sd-card-title-group">
              <div className="sd-card-icon-pill">
                <Package size={18} />
              </div>
              <h3 className="sd-card-title">My Listings</h3>
            </div>
            <Link to="/seller/materials" className="sd-view-all-link">
              <span>View All</span>
              <ArrowRight size={14} />
            </Link>
          </div>

          <div className="sd-listings-grid">
            {previewListings.length > 0 ? (
              previewListings.map(m => {
                const isLive = m.auction?.status === 'active' && !m.auction?.winner
                const price = m.currentHighestBid || m.startingPrice || 0
                const unit = m.unit || 'kg'
                const imgUrl = m.images?.[0] ? getImageUrl(m.images[0]) : null

                return (
                  <div key={m._id} className="sd-listing-card">
                    <div className="sd-listing-img-wrap">
                      {imgUrl ? (
                        <img
                          src={imgUrl}
                          alt={m.name}
                          className="sd-listing-img"
                          onError={e => {
                            e.currentTarget.src = '/hero-scrap.jpg'
                          }}
                        />
                      ) : (
                        <img src="/hero-scrap.jpg" alt="" className="sd-listing-img" />
                      )}
                      {isLive && (
                        <div className="sd-listing-badge">
                          <span className="sd-live-pulse-dot" />
                          <span>Live</span>
                        </div>
                      )}
                    </div>
                    <div className="sd-listing-body">
                      <h4 className="sd-listing-name" title={m.name}>{m.name}</h4>
                      <div className="sd-listing-meta">
                        <span className="sd-listing-price">₹{price.toLocaleString('en-IN')}/{unit}</span>
                        <span className="sd-listing-qty">{m.quantity} {unit}</span>
                      </div>
                      <div className="sd-listing-actions">
                        <Link to={`/materials/${m._id}`} className="sd-listing-btn view">
                          <Eye size={12} />
                          <span>View</span>
                        </Link>
                        <Link to={`/seller/materials?edit=${m._id}`} className="sd-listing-btn edit">
                          <Edit3 size={12} />
                          <span>Edit</span>
                        </Link>
                      </div>
                    </div>
                  </div>
                )
              })
            ) : (
              <div style={{ gridColumn: 'span 3', textAlign: 'center', padding: '40px 16px' }}>
                <p style={{ color: 'var(--text-muted)', marginBottom: 12 }}>You have no scrap listings yet.</p>
                <Link to="/seller/add" className="btn btn-primary btn-sm">
                  <Plus size={14} style={{ marginRight: 4 }} />
                  Add Your First Scrap Material
                </Link>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
