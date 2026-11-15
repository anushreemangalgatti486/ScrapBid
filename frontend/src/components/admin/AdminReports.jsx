import React, { useEffect, useState, useMemo } from 'react'
import {
  BarChart3, Download, Users, Package, Gavel,
  CreditCard, ShieldCheck, CheckCircle2, XCircle,
  Clock, IndianRupee, Filter, Calendar, RefreshCw
} from 'lucide-react'
import {
  ResponsiveContainer, BarChart, Bar, LineChart, Line,
  PieChart, Pie, Cell, XAxis, YAxis, CartesianGrid, Tooltip, Legend
} from 'recharts'
import api, { adminAPI } from '../../services/api'
import toast from 'react-hot-toast'

const CATEGORY_COLORS = ['#16A34A', '#EA580C', '#D97706', '#0284C7', '#DC2626', '#9333EA', '#0D9488', '#64748B']

export default function AdminReports({ setTitle }) {
  useEffect(() => {
    if (typeof setTitle === 'function') setTitle('Reports & Analytics')
  }, [setTitle])

  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [dateFilter, setDateFilter] = useState('all') // '30d' | '90d' | 'all'

  const loadReportData = async () => {
    setLoading(true)
    try {
      const res = await api.get('/admin/reports')
      setData(res.data)
    } catch (err) {
      toast.error('Failed to load reports data')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    loadReportData()
  }, [])

  // Export to CSV
  const exportCSV = (type = 'users') => {
    if (!data) return
    let csvContent = 'data:text/csv;charset=utf-8,'

    if (type === 'users' && data.users) {
      csvContent += 'Name,Email,Role,Business Name,Verification Status,Registered Date\n'
      data.users.forEach(u => {
        csvContent += `"${u.name || ''}","${u.email || ''}","${u.role || ''}","${u.businessName || ''}","${u.verificationStatus || ''}","${u.createdAt ? new Date(u.createdAt).toISOString().split('T')[0] : ''}"\n`
      })
    } else if (type === 'transactions' && data.transactions) {
      csvContent += 'Transaction ID,Material,Buyer,Seller,Final Amount,Status,Date\n'
      data.transactions.forEach(t => {
        csvContent += `"${t._id}","${t.material?.name || ''}","${t.buyer?.name || ''}","${t.seller?.name || ''}","${t.finalAmount || t.totalAmount || 0}","${t.paymentStatus || ''}","${t.createdAt ? new Date(t.createdAt).toISOString().split('T')[0] : ''}"\n`
      })
    } else if (type === 'materials' && data.materials) {
      csvContent += 'Material Name,Category,Quantity,Unit,Starting Price,Highest Bid,Status,Created Date\n'
      data.materials.forEach(m => {
        csvContent += `"${m.name || ''}","${m.category || ''}","${m.quantity || 0}","${m.unit || ''}","${m.startingPrice || 0}","${m.currentHighestBid || 0}","${m.auction?.status || ''}","${m.createdAt ? new Date(m.createdAt).toISOString().split('T')[0] : ''}"\n`
      })
    }

    const encodedUri = encodeURI(csvContent)
    const link = document.createElement('a')
    link.setAttribute('href', encodedUri)
    link.setAttribute('download', `scrapbid_${type}_report_${new Date().toISOString().split('T')[0]}.csv`)
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    toast.success(`Exported ${type} report to CSV`)
  }

  const categoryDistribution = useMemo(() => {
    if (!data?.materials) return []
    const counts = {}
    data.materials.forEach(m => {
      const cat = m.category || 'Other'
      counts[cat] = (counts[cat] || 0) + 1
    })
    return Object.entries(counts).map(([name, count], idx) => ({
      name,
      count,
      color: CATEGORY_COLORS[idx % CATEGORY_COLORS.length],
    }))
  }, [data?.materials])

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div className="skeleton" style={{ height: 120, borderRadius: 20 }} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
          {[1, 2, 3, 4].map(i => (
            <div key={i} className="skeleton" style={{ height: 110, borderRadius: 16 }} />
          ))}
        </div>
        <div className="skeleton" style={{ height: 350, borderRadius: 20 }} />
      </div>
    )
  }

  const s = data?.summary || {}

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
      {/* Top action bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14 }}>
        <div>
          <h2 style={{ margin: '0 0 4px', fontSize: '1.4rem', fontWeight: 800 }}>Platform Reports & Metrics</h2>
          <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            Comprehensive reporting on platform growth, liquidity, category distribution, and verification volume.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={loadReportData}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <RefreshCw size={14} /> Refresh
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={() => exportCSV('users')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Download size={14} /> Export Users CSV
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => exportCSV('transactions')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Download size={14} /> Export Transactions CSV
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => exportCSV('materials')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <Download size={14} /> Export Listings CSV
          </button>
        </div>
      </div>

      {/* KPI Cards Row */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16 }}>
        <div className="card" style={{ padding: 20, borderRadius: 18 }}>
          <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 8 }}>
            Total User Base
          </div>
          <div style={{ fontSize: '1.8rem', fontWeight: 800, color: 'var(--text-primary)' }}>
            {s.totalUsers || 0}
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 4 }}>
            {s.totalBuyers || 0} Buyers · {s.totalSellers || 0} Sellers
          </div>
        </div>

        <div className="card" style={{ padding: 20, borderRadius: 18 }}>
          <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 8 }}>
            Total Material Listings
          </div>
          <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#0284C7' }}>
            {s.totalListings || 0}
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 4 }}>
            {s.activeAuctions || 0} Active Live Auctions
          </div>
        </div>

        <div className="card" style={{ padding: 20, borderRadius: 18 }}>
          <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 8 }}>
            Total Transaction Volume
          </div>
          <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#16A34A' }}>
            ₹{(s.totalTransactionValue || 0).toLocaleString('en-IN')}
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 4 }}>
            {s.completedTransactions || 0} Completed Deals
          </div>
        </div>

        <div className="card" style={{ padding: 20, borderRadius: 18 }}>
          <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', marginBottom: 8 }}>
            Pending KYC Verifications
          </div>
          <div style={{ fontSize: '1.8rem', fontWeight: 800, color: '#D97706' }}>
            {s.pendingKYC || 0}
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 4 }}>
            Awaiting Admin Review
          </div>
        </div>
      </div>

      {/* Chart Section */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(360px, 1fr))', gap: 20 }}>
        {/* Category Breakdown */}
        <div className="card" style={{ padding: 22, borderRadius: 20 }}>
          <h3 style={{ margin: '0 0 16px', fontSize: '1.05rem', fontWeight: 800 }}>Category Distribution</h3>
          <div style={{ height: 260 }}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={categoryDistribution}
                  dataKey="count"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={85}
                  label={({ name, percent }) => `${name} (${(percent * 100).toFixed(0)}%)`}
                >
                  {categoryDistribution.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Transaction Status Summary */}
        <div className="card" style={{ padding: 22, borderRadius: 20 }}>
          <h3 style={{ margin: '0 0 16px', fontSize: '1.05rem', fontWeight: 800 }}>Deal & Settlement Breakdown</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 16px', background: 'var(--bg-secondary)', borderRadius: 12 }}>
              <span style={{ fontWeight: 600 }}>Total Deals Created</span>
              <strong style={{ fontSize: '1.05rem' }}>{s.totalTransactions || 0}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 16px', background: '#DCFCE7', borderRadius: 12, color: '#166534' }}>
              <span style={{ fontWeight: 600 }}>Completed & Settled Deals</span>
              <strong style={{ fontSize: '1.05rem' }}>{s.completedTransactions || 0}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 16px', background: '#FEE2E2', borderRadius: 12, color: '#991B1B' }}>
              <span style={{ fontWeight: 600 }}>Cancelled Deals</span>
              <strong style={{ fontSize: '1.05rem' }}>{s.cancelledTransactions || 0}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 16px', background: 'var(--bg-secondary)', borderRadius: 12 }}>
              <span style={{ fontWeight: 600 }}>Verified Platform Revenue</span>
              <strong style={{ fontSize: '1.05rem', color: '#16A34A' }}>₹{(s.totalRevenue || 0).toLocaleString('en-IN')}</strong>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
