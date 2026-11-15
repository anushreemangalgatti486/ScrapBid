import React, { useState, useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import DashboardLayout from '../../components/common/DashboardLayout'
import {
  LayoutDashboard, Search, Zap, Gavel, Trophy,
  CreditCard, Bell, BarChart3, User, Settings
} from 'lucide-react'
import BuyerOverview         from '../../components/buyer/BuyerOverview'
import BuyerExploreMaterials from '../../components/buyer/BuyerExploreMaterials'
import BuyerLiveAuctions     from '../../components/buyer/BuyerLiveAuctions'
import BuyerMyBids           from '../../components/buyer/BuyerMyBids'
import BuyerTransactions     from '../../components/buyer/BuyerTransactions'
import BuyerNotifications    from '../../components/buyer/BuyerNotifications'
import BuyerAnalytics        from '../../components/buyer/BuyerAnalytics'
import BuyerProfile          from '../../components/buyer/BuyerProfile'
import { buyerAPI } from '../../services/api'
import { useAuth } from '../../context/AuthContext'

export default function BuyerDashboard() {
  const [pageTitle, setPageTitle] = useState('Dashboard')
  const [liveAuctionsCount, setLiveAuctionsCount] = useState(0)
  const { unreadCount } = useAuth()

  useEffect(() => {
    buyerAPI.getStats()
      .then(res => {
        if (res.data?.activeBids != null) {
          setLiveAuctionsCount(res.data.activeBids)
        }
      })
      .catch(() => {})
  }, [])

  const navItems = [
    { to: '/buyer/overview',      label: 'Overview',           icon: <LayoutDashboard size={18} />, exact: true },
    { to: '/buyer/explore',       label: 'Explore Materials',  icon: <Search size={18} /> },
    { to: '/buyer/auctions',      label: 'Live Auctions',      icon: <Zap size={18} />, badge: liveAuctionsCount },
    { to: '/buyer/bids',          label: 'My Bids',            icon: <Gavel size={18} /> },
    { to: '/buyer/won',           label: 'Won Auctions',       icon: <Trophy size={18} /> },
    { to: '/buyer/transactions',  label: 'Transactions',       icon: <CreditCard size={18} /> },
    { to: '/buyer/analytics',     label: 'Analytics',          icon: <BarChart3 size={18} /> },
    { to: '/buyer/profile',       label: 'Business Profile',   icon: <User size={18} /> },
    { to: '/buyer/notifications', label: 'Notifications',      icon: <Bell size={18} />, badge: unreadCount },
    { to: '/buyer/settings',      label: 'Settings',           icon: <Settings size={18} /> },
  ]

  return (
    <DashboardLayout
      navItems={navItems}
      title={pageTitle}
      variant="buyer"
    >
      <Routes>
        <Route index                element={<Navigate to="overview" replace />} />
        <Route path="overview"      element={<BuyerOverview          setTitle={setPageTitle} />} />
        <Route path="explore"       element={<BuyerExploreMaterials  setTitle={setPageTitle} />} />
        <Route path="auctions"      element={<BuyerLiveAuctions      setTitle={setPageTitle} />} />
        <Route path="bids"          element={<BuyerMyBids            setTitle={setPageTitle} />} />
        <Route path="won"           element={<BuyerMyBids      won   setTitle={setPageTitle} />} />
        <Route path="transactions"  element={<BuyerTransactions      setTitle={setPageTitle} />} />
        <Route path="notifications" element={<BuyerNotifications     setTitle={setPageTitle} />} />
        <Route path="analytics"     element={<BuyerAnalytics         setTitle={setPageTitle} />} />
        <Route path="profile"       element={<BuyerProfile           setTitle={setPageTitle} />} />
        <Route path="settings"      element={<BuyerProfile           setTitle={setPageTitle} />} />
        <Route path="*"             element={<Navigate to="overview" replace />} />
      </Routes>
    </DashboardLayout>
  )
}
