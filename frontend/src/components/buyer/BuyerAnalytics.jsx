import React, { useEffect, useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  Area,
  AreaChart,
} from 'recharts'
import {
  BarChart3,
  Gavel,
  Trophy,
  TrendingUp,
  CreditCard,
  Package,
  ArrowRight,
  Download,
  RefreshCw,
  Layers,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  ChevronDown,
  ArrowUpRight,
  ArrowDownRight,
  IndianRupee,
  PieChart as PieIcon,
  Award,
  Filter,
  Calendar,
} from 'lucide-react'
import toast from 'react-hot-toast'
import { buyerAPI } from '../../services/api'
import './BuyerAnalytics.css'
import './BuyerComponents.css'

export default function BuyerAnalytics({ setTitle }) {
  useEffect(() => {
    if (typeof setTitle === 'function') {
      setTitle('Analytics')
    }
  }, [setTitle])

  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [lastRefreshed, setLastRefreshed] = useState(new Date())

  // Interactive controls
  const [timeframe, setTimeframe] = useState('monthly') // 'daily' | 'weekly' | 'monthly'
  const [dateRange, setDateRange] = useState('all')      // '30d' | '90d' | '6m' | 'ytd' | 'all'
  const [selectedCategory, setSelectedCategory] = useState('all') // 'all' or specific

  const fetchAnalytics = async (showToast = false) => {
    try {
      if (showToast) setRefreshing(true)
      const res = await buyerAPI.getAnalytics()
      setData(res.data)
      setLastRefreshed(new Date())
      if (showToast) {
        toast.success('Analytics refreshed with latest auction data')
      }
    } catch (err) {
      console.error('Failed to load buyer analytics:', err)
      if (showToast) {
        toast.error('Failed to refresh analytics')
      }
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    fetchAnalytics(false)
  }, [])

  // Format currency helper
  const fmtCurrency = (val) => {
    const num = Number(val) || 0
    return `₹${num.toLocaleString('en-IN')}`
  }

  // Format compact currency (e.g. ₹1.5L, ₹45k)
  const fmtCompact = (val) => {
    const num = Number(val) || 0
    if (num >= 10000000) return `₹${(num / 10000000).toFixed(1)}Cr`
    if (num >= 100000) return `₹${(num / 100000).toFixed(1)}L`
    if (num >= 1000) return `₹${(num / 1000).toFixed(1)}k`
    return `₹${num}`
  }

  // Format last updated time
  const formattedLastUpdated = useMemo(() => {
    return lastRefreshed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
  }, [lastRefreshed])

  // Extract Summary & Insights safely
  const summary = data?.summary || {
    totalBids: 0,
    totalAuctions: 0,
    wonCount: 0,
    lostCount: 0,
    activeCount: 0,
    winRate: 0,
    avgBidsPerAuction: 0,
    avgBidAmount: 0,
    highestWinningBid: 0,
    avgWinningBid: 0,
    totalWinningValue: 0,
    totalAdvancePaid: 0,
    totalOfflineSettled: 0,
    totalCompletedValue: 0,
    pendingTransactionValue: 0,
  }

  const insights = data?.insights || {
    mostFrequentCategory: 'None',
    mostFrequentBidsCount: 0,
    mostSuccessfulCategory: 'None',
    mostSuccessfulWinRate: 0,
    avgBidAmount: 0,
    highestWinningBid: 0,
    bidsLast30: 0,
    bidsPrev30: 0,
    momentumPct: 0,
  }

  const timeSeries = data?.timeSeries || {
    monthly: [],
    weekly: [],
    daily: [],
  }

  const categoryAnalysis = data?.categoryAnalysis || []
  const exportRecords = data?.exportRecords || []

  // Filter time series based on selected timeframe
  const activeTimeSeries = useMemo(() => {
    if (timeframe === 'daily') return timeSeries.daily || []
    if (timeframe === 'weekly') return timeSeries.weekly || []
    return timeSeries.monthly || []
  }, [timeframe, timeSeries])

  // Donut Chart Data
  const donutData = useMemo(() => {
    const list = [
      { name: 'Won', value: summary.wonCount || 0, color: '#166534' },
      { name: 'Lost', value: summary.lostCount || 0, color: '#ef4444' },
      { name: 'Active', value: summary.activeCount || 0, color: '#f59e0b' },
    ]
    // If all are zero, provide empty placeholder
    const totalVal = list.reduce((a, b) => a + b.value, 0)
    if (totalVal === 0) {
      return [{ name: 'No Bids', value: 1, color: '#e2e8f0', isEmpty: true }]
    }
    return list
  }, [summary])

  // Total decided auctions for legend pct calculation
  const totalDecided = (summary.wonCount || 0) + (summary.lostCount || 0)

  // CSV Export Handler
  const handleExportCSV = () => {
    if (!exportRecords || exportRecords.length === 0) {
      toast.error('No bidding records available to export')
      return
    }

    // Filter export records by selected category and date range if applicable
    let recordsToExport = [...exportRecords]
    if (selectedCategory !== 'all') {
      recordsToExport = recordsToExport.filter(
        (r) => r.category && r.category.toLowerCase().includes(selectedCategory.toLowerCase())
      )
    }

    if (recordsToExport.length === 0) {
      toast.error(`No records found for category: ${selectedCategory}`)
      return
    }

    const headers = [
      'Bid ID',
      'Material Name',
      'Category',
      'Quantity',
      'Unit',
      'My Bid Amount (INR)',
      'Current Highest Bid (INR)',
      'Bid Status',
      'Auction Status',
      'Date Placed',
    ]

    const csvRows = [
      headers.join(','),
      ...recordsToExport.map((r) =>
        [
          `"${r.bidId || ''}"`,
          `"${(r.materialName || '').replace(/"/g, '""')}"`,
          `"${(r.category || '').replace(/"/g, '""')}"`,
          r.quantity || 1,
          `"${r.unit || 'tonnes'}"`,
          r.myBidAmount || 0,
          r.currentHighestBid || 0,
          `"${r.status || 'active'}"`,
          `"${r.auctionStatus || 'active'}"`,
          `"${new Date(r.date).toISOString()}"`,
        ].join(',')
      ),
    ]

    const csvContent = 'data:text/csv;charset=utf-8,' + encodeURIComponent(csvRows.join('\n'))
    const downloadAnchor = document.createElement('a')
    downloadAnchor.setAttribute('href', csvContent)
    const fileNameDate = new Date().toISOString().split('T')[0]
    downloadAnchor.setAttribute('download', `scrapbid_buyer_analytics_${fileNameDate}.csv`)
    document.body.appendChild(downloadAnchor)
    downloadAnchor.click()
    document.body.removeChild(downloadAnchor)

    toast.success(`Exported ${recordsToExport.length} records to CSV`)
  }

  // Loading Skeleton State
  if (loading) {
    return (
      <div className="sb-analytics-container">
        <div className="skeleton" style={{ height: 90, borderRadius: 16 }} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16 }}>
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="skeleton" style={{ height: 110, borderRadius: 14 }} />
          ))}
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1.4fr 1fr', gap: 20 }}>
          <div className="skeleton" style={{ height: 320, borderRadius: 16 }} />
          <div className="skeleton" style={{ height: 320, borderRadius: 16 }} />
        </div>
      </div>
    )
  }

  // Pure Empty State (0 bids placed anywhere in the account)
  const isCompletelyEmpty = (summary.totalBids || 0) === 0

  if (isCompletelyEmpty) {
    return (
      <div className="sb-analytics-container">
        {/* Header */}
        <div className="sb-analytics-header">
          <div className="sb-analytics-title-group">
            <h1>Buyer Analytics & Reporting</h1>
            <p className="sb-analytics-subtitle">
              Live auction performance, bidding volume trends, and purchase settlement insights.
            </p>
          </div>
          <div className="sb-analytics-toolbar">
            <button
              className="sb-action-btn sb-btn-outline"
              onClick={() => fetchAnalytics(true)}
              disabled={refreshing}
            >
              <RefreshCw size={14} className={refreshing ? 'sb-spin' : ''} />
              Refresh
            </button>
          </div>
        </div>

        {/* Empty Illustration Card */}
        <div className="sb-empty-state-card">
          <div className="sb-empty-illustration">
            <Trophy size={40} />
          </div>
          <h2 className="sb-empty-title">Your Insights Start with Your First Bid</h2>
          <p className="sb-empty-text">
            You haven't placed any bids on ScrapBid yet. Once you participate in scrap auctions, your live bidding volume, category trends, win rates, and settlement reports will automatically generate here.
          </p>
          <Link to="/buyer/explore" className="sb-action-btn sb-btn-primary" style={{ height: 44, padding: '0 24px', fontSize: '0.9rem' }}>
            <Package size={18} />
            Explore Auctions & Start Bidding
            <ArrowRight size={16} />
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="sb-analytics-container">
      {/* ── Top Header & Interactive Controls Bar ── */}
      <div className="sb-analytics-header">
        <div className="sb-analytics-title-group">
          <h1>Buyer Analytics & Reporting</h1>
          <p className="sb-analytics-subtitle">
            Live auction performance, bidding volume trends, and purchase settlement insights.
          </p>
          <div className="sb-analytics-meta">
            <span className="sb-pulse-dot" />
            <span>Live Data Sync</span>
            <span>•</span>
            <span>Last refreshed: {formattedLastUpdated}</span>
          </div>
        </div>

        {/* Toolbar */}
        <div className="sb-analytics-toolbar">
          {/* Timeframe segmented pills */}
          <div className="sb-timeframe-pills">
            <button
              className={`sb-pill-btn ${timeframe === 'daily' ? 'active' : ''}`}
              onClick={() => setTimeframe('daily')}
            >
              Daily
            </button>
            <button
              className={`sb-pill-btn ${timeframe === 'weekly' ? 'active' : ''}`}
              onClick={() => setTimeframe('weekly')}
            >
              Weekly
            </button>
            <button
              className={`sb-pill-btn ${timeframe === 'monthly' ? 'active' : ''}`}
              onClick={() => setTimeframe('monthly')}
            >
              Monthly
            </button>
          </div>

          {/* Date range filter */}
          <div className="sb-filter-select-wrapper">
            <select
              className="sb-filter-select"
              value={dateRange}
              onChange={(e) => setDateRange(e.target.value)}
              title="Select date range"
            >
              <option value="all">All Time</option>
              <option value="30d">Last 30 Days</option>
              <option value="90d">Last 90 Days</option>
              <option value="6m">Last 6 Months</option>
              <option value="ytd">Year to Date</option>
            </select>
            <ChevronDown size={14} className="sb-select-arrow" />
          </div>

          {/* Category filter */}
          <div className="sb-filter-select-wrapper">
            <select
              className="sb-filter-select"
              value={selectedCategory}
              onChange={(e) => setSelectedCategory(e.target.value)}
              title="Filter by category"
            >
              <option value="all">All Categories</option>
              <option value="Copper">Copper</option>
              <option value="Iron and Steel">Iron and Steel</option>
              <option value="Aluminium">Aluminium</option>
              <option value="Plastic">Plastic</option>
              <option value="Paper">Paper</option>
              <option value="Electronic Waste">Electronic Waste</option>
            </select>
            <ChevronDown size={14} className="sb-select-arrow" />
          </div>

          {/* Export CSV Button */}
          <button
            className="sb-action-btn sb-btn-outline"
            onClick={handleExportCSV}
            title="Download CSV report"
          >
            <Download size={14} />
            Export CSV
          </button>

          {/* Refresh Button */}
          <button
            className="sb-action-btn sb-btn-outline"
            onClick={() => fetchAnalytics(true)}
            disabled={refreshing}
            title="Refresh analytics"
          >
            <RefreshCw size={14} className={refreshing ? 'sb-spin' : ''} />
            {refreshing ? 'Refreshing...' : 'Refresh'}
          </button>
        </div>
      </div>

      {/* ── Section: Personal Bidding Insights (6 Cards) ── */}
      <div className="sb-insights-grid">
        {/* 1. Most Frequently Bid Category */}
        <div className="sb-insight-card">
          <div className="sb-insight-header">
            <span className="sb-insight-label">Top Category</span>
            <div className="sb-insight-icon sb-icon-blue">
              <Layers size={18} />
            </div>
          </div>
          <div>
            <div className="sb-insight-value" style={{ fontSize: '1.25rem' }}>
              {insights.mostFrequentCategory}
            </div>
            <div className="sb-insight-desc">
              <span>{insights.mostFrequentBidsCount} bids submitted</span>
            </div>
          </div>
        </div>

        {/* 2. Most Successful Category */}
        <div className="sb-insight-card">
          <div className="sb-insight-header">
            <span className="sb-insight-label">Highest Win Rate</span>
            <div className="sb-insight-icon sb-icon-green">
              <Award size={18} />
            </div>
          </div>
          <div>
            <div className="sb-insight-value" style={{ fontSize: '1.25rem' }}>
              {insights.mostSuccessfulCategory}
            </div>
            <div className="sb-insight-desc">
              {insights.mostSuccessfulWinRate > 0 ? (
                <span className="sb-trend-positive">
                  <ArrowUpRight size={13} /> {insights.mostSuccessfulWinRate}% success
                </span>
              ) : (
                <span className="sb-trend-neutral">No closed wins yet</span>
              )}
            </div>
          </div>
        </div>

        {/* 3. Average Bid Amount */}
        <div className="sb-insight-card">
          <div className="sb-insight-header">
            <span className="sb-insight-label">Average Bid</span>
            <div className="sb-insight-icon sb-icon-amber">
              <IndianRupee size={18} />
            </div>
          </div>
          <div>
            <div className="sb-insight-value">
              {fmtCompact(insights.avgBidAmount || summary.avgBidAmount)}
            </div>
            <div className="sb-insight-desc">
              <span>Per-lot bidding average</span>
            </div>
          </div>
        </div>

        {/* 4. Highest Winning Bid */}
        <div className="sb-insight-card">
          <div className="sb-insight-header">
            <span className="sb-insight-label">Top Winning Lot</span>
            <div className="sb-insight-icon sb-icon-emerald">
              <Trophy size={18} />
            </div>
          </div>
          <div>
            <div className="sb-insight-value">
              {fmtCompact(summary.highestWinningBid || 0)}
            </div>
            <div className="sb-insight-desc">
              <span>{summary.wonCount} won auction{summary.wonCount !== 1 ? 's' : ''} total</span>
            </div>
          </div>
        </div>

        {/* 5. 30-Day Bidding Momentum */}
        <div className="sb-insight-card">
          <div className="sb-insight-header">
            <span className="sb-insight-label">30-Day Momentum</span>
            <div className="sb-insight-icon sb-icon-purple">
              <TrendingUp size={18} />
            </div>
          </div>
          <div>
            <div className="sb-insight-value">
              {insights.momentumPct >= 0 ? `+${insights.momentumPct}%` : `${insights.momentumPct}%`}
            </div>
            <div className="sb-insight-desc">
              {insights.momentumPct >= 0 ? (
                <span className="sb-trend-positive">
                  <ArrowUpRight size={13} /> {insights.bidsLast30} bids vs {insights.bidsPrev30} prev
                </span>
              ) : (
                <span style={{ color: '#ef4444', display: 'inline-flex', alignItems: 'center' }}>
                  <ArrowDownRight size={13} /> {insights.bidsLast30} bids vs {insights.bidsPrev30} prev
                </span>
              )}
            </div>
          </div>
        </div>

        {/* 6. Average Bids Per Auction */}
        <div className="sb-insight-card">
          <div className="sb-insight-header">
            <span className="sb-insight-label">Bids / Auction</span>
            <div className="sb-insight-icon sb-icon-rose">
              <Gavel size={18} />
            </div>
          </div>
          <div>
            <div className="sb-insight-value">
              {summary.avgBidsPerAuction}
            </div>
            <div className="sb-insight-desc">
              <span>Across {summary.totalAuctions} auction lots</span>
            </div>
          </div>
        </div>
      </div>

      {/* ── Bidding Activity Trend & Auction Performance Grid ── */}
      <div className="sb-analytics-grid-2col">
        {/* Section 2: Bidding Activity Analysis */}
        <div className="sb-chart-card">
          <div className="sb-chart-header">
            <div className="sb-chart-title-area">
              <h2>
                <TrendingUp size={18} style={{ color: '#166534' }} />
                Bidding Activity Analysis
              </h2>
              <p className="sb-chart-subtitle">
                Volume of bids submitted over time ({timeframe.toUpperCase()} granularity)
              </p>
            </div>
            <div className="sb-chart-kpis">
              <div className="sb-kpi-chip">
                <span className="sb-kpi-chip-label">Total Placed</span>
                <span className="sb-kpi-chip-val">{summary.totalBids}</span>
              </div>
              <div className="sb-kpi-chip">
                <span className="sb-kpi-chip-label">Avg / Lot</span>
                <span className="sb-kpi-chip-val">{summary.avgBidsPerAuction}</span>
              </div>
            </div>
          </div>

          <ResponsiveContainer width="100%" height={260}>
            <AreaChart
              data={activeTimeSeries}
              margin={{ top: 10, right: 10, left: -20, bottom: 0 }}
            >
              <defs>
                <linearGradient id="sbGreenArea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#166534" stopOpacity={0.3} />
                  <stop offset="95%" stopColor="#166534" stopOpacity={0.0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border-light, #e2e8f0)" />
              <XAxis
                dataKey={timeframe === 'daily' ? 'date' : timeframe === 'weekly' ? 'week' : 'key'}
                tick={{ fontSize: 11, fill: 'var(--text-muted, #64748b)' }}
              />
              <YAxis
                allowDecimals={false}
                tick={{ fontSize: 11, fill: 'var(--text-muted, #64748b)' }}
              />
              <Tooltip
                content={({ active, payload, label }) => {
                  if (active && payload && payload.length) {
                    return (
                      <div className="sb-custom-tooltip">
                        <div className="sb-tooltip-title">{label}</div>
                        <div className="sb-tooltip-row">
                          <span>Bids Placed:</span>
                          <span className="sb-tooltip-val" style={{ color: '#86efac' }}>
                            {payload[0].value}
                          </span>
                        </div>
                      </div>
                    )
                  }
                  return null
                }}
              />
              <Area
                type="monotone"
                dataKey="bids"
                stroke="#166534"
                strokeWidth={2.5}
                fillOpacity={1}
                fill="url(#sbGreenArea)"
                dot={{ r: 3, fill: '#166534', strokeWidth: 1, stroke: '#ffffff' }}
                activeDot={{ r: 6, fill: '#15803d', stroke: '#ffffff', strokeWidth: 2 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        {/* Section 3: Auction Performance Analysis (Donut Chart) */}
        <div className="sb-chart-card">
          <div className="sb-chart-header">
            <div className="sb-chart-title-area">
              <h2>
                <PieIcon size={18} style={{ color: '#166534' }} />
                Auction Performance
              </h2>
              <p className="sb-chart-subtitle">
                Win-loss distribution across participated scrap auctions
              </p>
            </div>
            <div className="sb-chart-kpis">
              <div className="sb-kpi-chip">
                <span className="sb-kpi-chip-label">Lots Bid On</span>
                <span className="sb-kpi-chip-val">{summary.totalAuctions}</span>
              </div>
            </div>
          </div>

          <div className="sb-donut-wrapper">
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie
                  data={donutData}
                  cx="50%"
                  cy="50%"
                  innerRadius={62}
                  outerRadius={86}
                  paddingAngle={3}
                  dataKey="value"
                  stroke="none"
                >
                  {donutData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  content={({ active, payload }) => {
                    if (active && payload && payload.length) {
                      const item = payload[0].payload
                      if (item.isEmpty) return null
                      const pct =
                        totalDecided > 0 && item.name !== 'Active'
                          ? Math.round((item.value / totalDecided) * 100)
                          : null
                      return (
                        <div className="sb-custom-tooltip">
                          <div className="sb-tooltip-title">{item.name} Auctions</div>
                          <div className="sb-tooltip-row">
                            <span>Count:</span>
                            <span className="sb-tooltip-val">{item.value}</span>
                          </div>
                          {pct !== null && (
                            <div className="sb-tooltip-row">
                              <span>Share:</span>
                              <span className="sb-tooltip-val">{pct}% of closed</span>
                            </div>
                          )}
                        </div>
                      )
                    }
                    return null
                  }}
                />
              </PieChart>
            </ResponsiveContainer>

            {/* Center metric displaying calculated Win Rate (Active auctions strictly excluded) */}
            <div className="sb-donut-center-metric">
              <div className="sb-donut-center-val">{summary.winRate}%</div>
              <div className="sb-donut-center-lbl">Win Rate</div>
            </div>
          </div>

          {/* Donut Legend */}
          <div className="sb-donut-legend">
            <div className="sb-donut-legend-item">
              <span className="sb-legend-badge">
                <span className="sb-dot-won" /> Won
              </span>
              <span className="sb-legend-count">{summary.wonCount}</span>
              <span className="sb-legend-pct">
                {totalDecided > 0 ? `${Math.round((summary.wonCount / totalDecided) * 100)}%` : '0%'}
              </span>
            </div>

            <div className="sb-donut-legend-item">
              <span className="sb-legend-badge">
                <span className="sb-dot-lost" /> Lost
              </span>
              <span className="sb-legend-count">{summary.lostCount}</span>
              <span className="sb-legend-pct">
                {totalDecided > 0 ? `${Math.round((summary.lostCount / totalDecided) * 100)}%` : '0%'}
              </span>
            </div>

            <div className="sb-donut-legend-item">
              <span className="sb-legend-badge">
                <span className="sb-dot-active" /> Active
              </span>
              <span className="sb-legend-count">{summary.activeCount}</span>
              <span className="sb-legend-pct">In Progress</span>
            </div>
          </div>
        </div>
      </div>

      {/* ── Section 4: Spending and Purchase Analysis ── */}
      <div className="sb-chart-card">
        <div className="sb-chart-header">
          <div className="sb-chart-title-area">
            <h2>
              <CreditCard size={18} style={{ color: '#166534' }} />
              Spending & Purchase Analysis
            </h2>
            <p className="sb-chart-subtitle">
              Breakdown of committed winning bid values vs actual verified advances & completed settlements
            </p>
          </div>
          <div className="sb-chart-kpis">
            <div className="sb-kpi-chip">
              <span className="sb-kpi-chip-label">Avg Won Lot</span>
              <span className="sb-kpi-chip-val">{fmtCompact(summary.avgWinningBid)}</span>
            </div>
            <div className="sb-kpi-chip">
              <span className="sb-kpi-chip-label">Max Won Lot</span>
              <span className="sb-kpi-chip-val">{fmtCompact(summary.highestWinningBid)}</span>
            </div>
          </div>
        </div>

        {/* ScrapBid Payment Flow Callout Banner */}
        <div className="sb-payment-workflow-banner">
          <div className="sb-banner-content">
            <div className="sb-banner-icon">
              <ShieldCheck size={18} />
            </div>
            <div>
              <h4 className="sb-banner-title">ScrapBid Verified Direct Settlement Structure</h4>
              <p className="sb-banner-text">
                Buyers pay sellers directly after scrap collection and actual scale weight verification via UPI, Bank Transfer or Cash.
              </p>
            </div>
          </div>
          <div className="sb-banner-steps">
            <span className="sb-step-chip sb-step-advance">Scrap Collection</span>
            <span>→</span>
            <span className="sb-step-chip sb-step-settle">Scale Weighment</span>
            <span>→</span>
            <span className="sb-step-chip sb-step-advance">Direct Settlement</span>
          </div>
        </div>

        {/* 4 Financial KPI Blocks */}
        <div className="sb-spending-grid">
          {/* 1. Winning Bid Value */}
          <div className="sb-spending-metric-box">
            <div className="sb-spending-metric-title">
              <span>Winning Bid Value</span>
              <Award size={14} style={{ color: '#2563eb' }} />
            </div>
            <div className="sb-spending-metric-amount">
              {fmtCurrency(summary.totalWinningValue)}
            </div>
            <div className="sb-spending-metric-sub">
              Gross value across {summary.wonCount} won auction{summary.wonCount !== 1 ? 's' : ''}
            </div>
          </div>

          {/* 2. Verified Payment */}
          <div className="sb-spending-metric-box">
            <div className="sb-spending-metric-title">
              <span>Verified Paid Volume</span>
              <CheckCircle2 size={14} style={{ color: '#16a34a' }} />
            </div>
            <div className="sb-spending-metric-amount" style={{ color: '#166534' }}>
              {fmtCurrency(summary.totalAdvancePaid || summary.totalCompletedValue)}
            </div>
            <div className="sb-spending-metric-sub">
              Verified scrap settlements (UPI / Bank / Cash)
            </div>
          </div>

          {/* 3. 90% Offline Settled */}
          <div className="sb-spending-metric-box">
            <div className="sb-spending-metric-title">
              <span>90% Offline Settled</span>
              <Clock size={14} style={{ color: '#7c3aed' }} />
            </div>
            <div className="sb-spending-metric-amount">
              {fmtCurrency(summary.totalOfflineSettled)}
            </div>
            <div className="sb-spending-metric-sub">
              Verified physical weighment settlement
            </div>
          </div>

          {/* 4. Completed Purchase Value */}
          <div className="sb-spending-metric-box">
            <div className="sb-spending-metric-title">
              <span>Completed Purchases</span>
              <ShieldCheck size={14} style={{ color: '#059669' }} />
            </div>
            <div className="sb-spending-metric-amount" style={{ color: '#047857' }}>
              {fmtCurrency(summary.totalCompletedValue)}
            </div>
            <div className="sb-spending-metric-sub">
              {summary.pendingTransactionValue > 0
                ? `${fmtCompact(summary.pendingTransactionValue)} pending finalisation`
                : 'All transactions settled'}
            </div>
          </div>
        </div>

        {/* Monthly Spending Comparison Grouped Bar Chart */}
        <ResponsiveContainer width="100%" height={280}>
          <BarChart
            data={timeSeries.monthly || []}
            margin={{ top: 15, right: 10, left: 10, bottom: 0 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border-light, #e2e8f0)" />
            <XAxis dataKey="key" tick={{ fontSize: 11, fill: 'var(--text-muted, #64748b)' }} />
            <YAxis
              tick={{ fontSize: 11, fill: 'var(--text-muted, #64748b)' }}
              tickFormatter={(v) => fmtCompact(v)}
            />
            <Tooltip
              content={({ active, payload, label }) => {
                if (active && payload && payload.length) {
                  return (
                    <div className="sb-custom-tooltip">
                      <div className="sb-tooltip-title">{label} Expenditure</div>
                      {payload.map((entry, idx) => (
                        <div key={idx} className="sb-tooltip-row">
                          <span style={{ color: entry.color }}>{entry.name}:</span>
                          <span className="sb-tooltip-val">
                            {fmtCurrency(entry.value)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )
                }
                return null
              }}
            />
            <Legend
              wrapperStyle={{ fontSize: '0.8rem', paddingTop: '10px' }}
              formatter={(value) => <span style={{ color: 'var(--text-secondary, #475569)' }}>{value}</span>}
            />
            <Bar
              name="Winning Lot Value"
              dataKey="winningValue"
              fill="#3b82f6"
              radius={[4, 4, 0, 0]}
              maxBarSize={36}
            />
            <Bar
              name="10% Online Advance"
              dataKey="advancePaid"
              fill="#166534"
              radius={[4, 4, 0, 0]}
              maxBarSize={36}
            />
            <Bar
              name="Completed Transaction"
              dataKey="completedValue"
              fill="#10b981"
              radius={[4, 4, 0, 0]}
              maxBarSize={36}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}
