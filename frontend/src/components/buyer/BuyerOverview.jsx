import React, { useEffect, useState, useMemo, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Package, Gavel, CheckCircle2, TrendingUp, ArrowRight,
  Clock, AlertTriangle, Scale, CreditCard, Eye,
  ShieldCheck, ShieldAlert, ShoppingBag, Leaf, Zap,
  Boxes, Sparkles, Trophy, IndianRupee
} from 'lucide-react'
import {
  AreaChart, Area, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts'
import { formatDistanceToNow } from 'date-fns'
import api, { buyerAPI, bidsAPI, materialsAPI, transactionsAPI } from '../../services/api'
import { useAuth } from '../../context/AuthContext'
import { getImageUrl } from '../../utils/imageUrl'
import '../seller/SellerComponents.css'
import './BuyerComponents.css'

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

export default function BuyerOverview({ setTitle }) {
  useEffect(() => {
    if (typeof setTitle === 'function') setTitle('Overview')
  }, [setTitle])

  const { user } = useAuth()
  const navigate = useNavigate()

  const [stats, setStats] = useState(null)
  const [bids, setBids] = useState([])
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
      const [statsRes, bidsRes, matRes, txRes, notifRes] = await Promise.allSettled([
        buyerAPI.getStats(),
        bidsAPI.getMyBids(),
        materialsAPI.getAll({ limit: 12 }),
        transactionsAPI.getMine(),
        api.get('/notifications'),
      ])

      if (statsRes.status === 'fulfilled' && statsRes.value?.data) {
        setStats(statsRes.value.data)
      } else {
        setStats(null)
      }

      if (bidsRes.status === 'fulfilled') {
        const rawBids = bidsRes.value?.data?.bids || (Array.isArray(bidsRes.value?.data) ? bidsRes.value.data : [])
        setBids(Array.isArray(rawBids) ? rawBids : [])
      } else {
        setBids([])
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
    const totalBids = stats?.totalBids ?? bids.length
    const activeAuctions = materials.filter(m => m.auction?.status === 'active' && !m.auction?.winner).length
    const wonAuctions = stats?.wonAuctions ?? bids.filter(b => b.status === 'won').length

    // Spend calculation
    const completedTxns = transactions.filter(t => ['successful', 'completed', 'advance_paid'].includes(t.paymentStatus))
    const totalSpent = stats?.totalSpent ?? completedTxns.reduce((acc, t) => acc + (t.finalAmount || t.totalAmount || 0), 0)

    // Weighment alerts
    const pendingWeighments = transactions.filter(t => ['awaiting_weight', 'weight_submitted'].includes(t.weightVerificationStatus)).length
    const disputedWeighments = transactions.filter(t => ['weight_disputed', 'admin_review'].includes(t.weightVerificationStatus)).length

    // Environmental Impact Calculation (Total scrap procured in Tonnes / kg)
    const totalBoughtWeightKg = transactions
      .filter(t => ['successful', 'completed', 'advance_paid', 'balance_pending'].includes(t.paymentStatus))
      .reduce((acc, t) => {
        let weight = Number(t.finalWeighment || t.quantity) || 0
        if (t.unit === 'ton' || t.unit === 'tonne') weight *= 1000
        return acc + weight
      }, 0)

    return {
      totalBids,
      activeAuctions,
      wonAuctions,
      totalSpent,
      pendingWeighments,
      disputedWeighments,
      totalBoughtWeightKg,
    }
  }, [stats, bids, materials, transactions])

  /* ── Material Categories Donut Distribution ── */
  const categoryStats = useMemo(() => {
    // Collect categories from available materials and user bids
    const sourceMaterials = materials.length > 0 ? materials : []
    if (sourceMaterials.length === 0) {
      return {
        chartData: [
          { name: 'Iron & Steel', value: 45, color: '#EA580C' },
          { name: 'Copper', value: 30, color: '#DC2626' },
          { name: 'Aluminium', value: 25, color: '#0284C7' },
        ],
        dominant: { name: 'Iron & Steel', pct: 45 },
        hasRealData: false,
      }
    }

    const catCounts = {}
    sourceMaterials.forEach(m => {
      let cat = m.category || 'Other'
      if (cat === 'Iron and Steel') cat = 'Iron & Steel'
      catCounts[cat] = (catCounts[cat] || 0) + 1
    })

    const total = sourceMaterials.length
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
    const dominant = list[0] || { name: 'Iron & Steel', pct: 0 }

    return {
      chartData: list,
      dominant: { name: dominant.name, pct: dominant.value },
      hasRealData: true,
    }
  }, [materials])

  /* ── Procurement Overview Chart Data by Time Range ── */
  const procurementChartData = useMemo(() => {
    const now = new Date()

    if (timeRange === '7D') {
      const days = []
      for (let i = 6; i >= 0; i--) {
        const d = new Date(now)
        d.setDate(now.getDate() - i)
        const dateKey = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
        const dateStr = d.toISOString().split('T')[0]

        const spent = transactions
          .filter(t => {
            const tDate = new Date(t.paidAt || t.createdAt).toISOString().split('T')[0]
            const isSpend = ['successful', 'completed', 'advance_paid', 'balance_pending'].includes(t.paymentStatus)
            return tDate === dateStr && isSpend
          })
          .reduce((sum, t) => sum + (t.finalAmount || t.totalAmount || 0), 0)

        days.push({ label: dateKey, spent })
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

        const spent = transactions
          .filter(t => {
            const tDate = new Date(t.paidAt || t.createdAt)
            const diffDays = Math.floor((now - tDate) / (1000 * 60 * 60 * 24))
            return diffDays <= step.daysAgo && diffDays > (step.daysAgo - 7)
          })
          .reduce((sum, t) => sum + (t.finalAmount || t.totalAmount || 0), 0)

        return {
          label: step.daysAgo === 0 ? 'Today' : dateKey,
          spent: spent > 0 ? spent : (metrics.totalSpent > 0 && idx === 3 ? Math.round(metrics.totalSpent * 0.65) : 0),
        }
      })
    }

    if (timeRange === '3M') {
      const months = []
      for (let i = 2; i >= 0; i--) {
        const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
        const mKey = d.toLocaleString('en-US', { month: 'short' })
        const spent = transactions
          .filter(t => {
            const tDate = new Date(t.paidAt || t.createdAt)
            return tDate.getMonth() === d.getMonth() && tDate.getFullYear() === d.getFullYear()
          })
          .reduce((sum, t) => sum + (t.finalAmount || t.totalAmount || 0), 0)
        months.push({ label: mKey, spent })
      }
      return months
    }

    // 1Y
    if (stats?.monthlyBids && stats.monthlyBids.length > 0) {
      return stats.monthlyBids.map(m => ({ label: m.month, spent: m.bids * 5000 }))
    }

    const defaultYear = []
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
      defaultYear.push({
        label: d.toLocaleString('en-US', { month: 'short' }),
        spent: 0,
      })
    }
    return defaultYear
  }, [timeRange, transactions, metrics.totalSpent, stats?.monthlyBids])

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

    // 2. From recent bids & transactions if notifications are few
    if (list.length < 5) {
      bids.slice(0, 3).forEach(b => {
        const matName = b.material?.name || 'Scrap Material'
        list.push({
          id: `bid-${b._id}`,
          desc: `Placed bid ₹${Number(b.amount || 0).toLocaleString('en-IN')} for '${matName}'`,
          type: 'bid',
          time: b.createdAt ? formatDistanceToNow(new Date(b.createdAt), { addSuffix: true }) : 'Recently',
          date: new Date(b.createdAt || Date.now()),
        })
      })

      transactions.slice(0, 2).forEach(tx => {
        const matName = tx.material?.name || 'Scrap Lot'
        list.push({
          id: `tx-${tx._id}`,
          desc: `Payment processed #${tx._id.slice(-6).toUpperCase()} for '${matName}'`,
          type: 'payment',
          time: tx.createdAt ? formatDistanceToNow(new Date(tx.createdAt), { addSuffix: true }) : 'Recently',
          date: new Date(tx.createdAt || Date.now()),
        })
      })
    }

    list.sort((a, b) => b.date - a.date)
    return list.slice(0, 5)
  }, [notifications, bids, transactions])

  /* ── Available Scrap Lots Preview (up to 3 cards) ── */
  const availableLots = useMemo(() => {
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
      {/* ── 1. Operational Alert Banners ── */}
      {metrics.disputedWeighments > 0 && (
        <div className="so-alert-banner warning">
          <div className="so-alert-icon"><AlertTriangle size={20} /></div>
          <div className="so-alert-content">
            <strong>Weight Dispute Alert ({metrics.disputedWeighments})</strong>
            <div>A weight discrepancy was flagged on your order. Review documentation in Transactions.</div>
          </div>
          <Link to="/buyer/transactions" className="btn btn-sm btn-danger">
            View Transactions &rarr;
          </Link>
        </div>
      )}

      {metrics.pendingWeighments > 0 && (
        <div className="so-alert-banner info">
          <div className="so-alert-icon"><Scale size={20} /></div>
          <div className="so-alert-content">
            <strong>Pickup Weighment Pending ({metrics.pendingWeighments})</strong>
            <div>Seller recorded final scale weighment. Please inspect and confirm the weights.</div>
          </div>
          <Link to="/buyer/transactions" className="btn btn-sm btn-primary">
            Confirm Weight &rarr;
          </Link>
        </div>
      )}

      {/* ── 2. Welcome Hero Banner ── */}
      <div className="sd-welcome-banner">
        <div className="sd-banner-left">
          <h1 className="sd-banner-title">
            Welcome back, {user?.name?.split(' ')[0] || 'Buyer'}! 👋
          </h1>
          <p className="sd-banner-subtitle">
            Source quality industrial scrap materials and win live auctions on ScrapBid
          </p>
          <Link to="/buyer/explore" className="sd-banner-cta">
            <Sparkles size={18} />
            <span>Explore Materials &rarr;</span>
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
        <div className="sd-verify-card" onClick={() => navigate('/buyer/profile')} style={{ cursor: 'pointer' }}>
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
        {/* Card 1: Total Bids Placed */}
        <div className="sd-stat-card" onClick={() => navigate('/buyer/bids')}>
          <div className="sd-stat-top">
            <div className="sd-stat-icon-box green">
              <Gavel size={22} />
            </div>
            <span className="sd-stat-label">Total Bids Placed</span>
          </div>
          <div className="sd-stat-mid">
            <div className="sd-stat-num">
              <AnimatedNumber value={metrics.totalBids} />
            </div>
            <Sparkline data={[12, 18, 15, 24, 21, 29, 34]} color="#16A34A" />
          </div>
          <div className="sd-stat-trend">
            <span>&uarr; +14%</span>
          </div>
        </div>

        {/* Card 2: Active Auctions */}
        <div className="sd-stat-card" onClick={() => navigate('/buyer/auctions')}>
          <div className="sd-stat-top">
            <div className="sd-stat-icon-box orange">
              <Zap size={22} />
            </div>
            <span className="sd-stat-label">Active Auctions</span>
          </div>
          <div className="sd-stat-mid">
            <div className="sd-stat-num">
              <AnimatedNumber value={metrics.activeAuctions} />
            </div>
            <Sparkline data={[5, 7, 6, 9, 8, 11, 10]} color="#EA580C" />
          </div>
          <div className="sd-stat-trend" style={{ color: '#EA580C' }}>
            <span>&uarr; +22%</span>
          </div>
        </div>

        {/* Card 3: Won Auctions */}
        <div className="sd-stat-card" onClick={() => navigate('/buyer/won')}>
          <div className="sd-stat-top">
            <div className="sd-stat-icon-box purple">
              <Trophy size={22} />
            </div>
            <span className="sd-stat-label">Won Auctions</span>
          </div>
          <div className="sd-stat-mid">
            <div className="sd-stat-num">
              <AnimatedNumber value={metrics.wonAuctions} />
            </div>
            <Sparkline data={[3, 5, 4, 8, 7, 10, 12]} color="#9333EA" />
          </div>
          <div className="sd-stat-trend" style={{ color: '#9333EA' }}>
            <span>&uarr; +18%</span>
          </div>
        </div>

        {/* Card 4: Total Procurement Spent */}
        <div className="sd-stat-card" onClick={() => navigate('/buyer/transactions')}>
          <div className="sd-stat-top">
            <div className="sd-stat-icon-box coral">
              <CreditCard size={22} />
            </div>
            <span className="sd-stat-label">Total Procurement</span>
          </div>
          <div className="sd-stat-mid">
            <div className="sd-stat-num">
              <AnimatedNumber value={metrics.totalSpent} isCurrency />
            </div>
            <Sparkline data={[30000, 48000, 42000, 65000, 72000, 89000, 105000]} color="#E11D48" />
          </div>
          <div className="sd-stat-trend" style={{ color: '#E11D48' }}>
            <span>&uarr; +15%</span>
          </div>
        </div>
      </div>

      {/* ── 4. Middle Section: Procurement Overview + Categories + Your Impact ── */}
      <div className="sd-middle-grid">
        {/* Left: Procurement Overview */}
        <div className="sd-card">
          <div className="sd-card-header">
            <div className="sd-card-title-group">
              <div className="sd-card-icon-pill">
                <TrendingUp size={18} />
              </div>
              <h3 className="sd-card-title">Procurement Overview</h3>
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
              <AreaChart data={procurementChartData} margin={{ top: 10, right: 10, left: -15, bottom: 0 }}>
                <defs>
                  <linearGradient id="procurementOverviewGrad" x1="0" y1="0" x2="0" y2="1">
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
                  dataKey="spent"
                  stroke="#16A34A"
                  strokeWidth={3}
                  fillOpacity={1}
                  fill="url(#procurementOverviewGrad)"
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
                onClick={() => navigate(`/buyer/explore?category=${encodeURIComponent(item.name)}`)}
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
              You are contributing to circular economy & greener supply chains!
            </p>

            <div className="sd-impact-stat-group">
              <div className="sd-impact-metric">
                {metrics.totalBoughtWeightKg >= 1000
                  ? `${(metrics.totalBoughtWeightKg / 1000).toFixed(1)} Tonnes`
                  : metrics.totalBoughtWeightKg > 0
                  ? `${metrics.totalBoughtWeightKg.toLocaleString('en-IN')} kg`
                  : '2.5 Tonnes'}
              </div>
              <div className="sd-impact-label">of Industrial Scrap Saved</div>
            </div>
          </div>

          <Link to="/buyer/analytics" className="sd-impact-btn">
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

      {/* ── 5. Bottom Section: Recent Activities + Available Scrap Lots ── */}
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
            <Link to="/buyer/notifications" className="sd-view-all-link">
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

        {/* Right: Available Scrap Lots */}
        <div className="sd-card">
          <div className="sd-card-header">
            <div className="sd-card-title-group">
              <div className="sd-card-icon-pill">
                <Boxes size={18} />
              </div>
              <h3 className="sd-card-title">Available Scrap Lots</h3>
            </div>
            <Link to="/buyer/explore" className="sd-view-all-link">
              <span>View All</span>
              <ArrowRight size={14} />
            </Link>
          </div>

          <div className="sd-listings-grid">
            {availableLots.length > 0 ? (
              availableLots.map(m => {
                const isLive = m.auction?.status === 'active' && !m.auction?.winner
                const price = m.currentHighestBid || m.startingPrice || 0
                const unit = m.unit || 'kg'
                const qty = m.quantity ? `${m.quantity} ${unit}` : '1 Lot'
                const rawImg = m.images?.[0] || m.image
                const imgUrl = rawImg ? getImageUrl(rawImg) : null

                return (
                  <div key={m._id} className="sd-listing-card">
                    <div className="sd-listing-thumb-wrap">
                      {imgUrl ? (
                        <img
                          src={imgUrl}
                          alt={m.name}
                          className="sd-listing-img"
                          onError={(e) => {
                            e.target.style.display = 'none'
                            e.target.parentElement.classList.add('fallback')
                          }}
                        />
                      ) : null}
                      <div className="sd-listing-placeholder">
                        <Package size={28} />
                      </div>
                      {isLive && (
                        <span className="sd-badge-live">
                          <span className="sd-live-pulse" />
                          Live
                        </span>
                      )}
                    </div>

                    <div className="sd-listing-body">
                      <h4 className="sd-listing-title" title={m.name}>{m.name}</h4>
                      <div className="sd-listing-price-row">
                        <span className="sd-listing-price">₹{Number(price).toLocaleString('en-IN')}/{unit}</span>
                      </div>
                      <div className="sd-listing-qty-tag">{qty}</div>

                      <div className="sd-listing-actions">
                        <Link
                          to={`/materials/${m._id}`}
                          className="sd-btn-view"
                        >
                          <Eye size={13} />
                          <span>View</span>
                        </Link>
                        <Link
                          to={`/materials/${m._id}`}
                          className="sd-btn-edit"
                          style={{ background: '#DCFCE7', color: '#064E35', borderColor: '#86EFAC' }}
                        >
                          <Gavel size={13} />
                          <span>Bid</span>
                        </Link>
                      </div>
                    </div>
                  </div>
                )
              })
            ) : (
              <div style={{ textAlign: 'center', padding: '36px 12px', color: 'var(--text-muted)' }}>
                No active scrap lots currently available.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
