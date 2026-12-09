import React, { useState, useEffect } from 'react'
import { Routes, Route, Navigate } from 'react-router-dom'
import DashboardLayout from '../../components/common/DashboardLayout'
import {
  LayoutDashboard, Users, ShieldCheck, Package,
  Gavel, CreditCard, BarChart3, Settings, Bell, User, ShieldAlert
} from 'lucide-react'
import AdminOverview        from '../../components/admin/AdminOverview'
import AdminUsers           from '../../components/admin/AdminUsers'
import AdminVerifications   from '../../components/admin/AdminVerifications'
import AdminListings        from '../../components/admin/AdminListings'
import AdminAuctions        from '../../components/admin/AdminAuctions'
import AdminTransactions    from '../../components/admin/AdminTransactions'
import AdminQualityDisputes from '../../components/admin/AdminQualityDisputes'
import AdminReports         from '../../components/admin/AdminReports'
import AdminSettings        from '../../components/admin/AdminSettings'
import AdminNotifications   from '../../components/admin/AdminNotifications'
import AdminProfile         from '../../components/admin/AdminProfile'
import { adminAPI, qualityAPI } from '../../services/api'
import { useAuth } from '../../context/AuthContext'

export default function AdminDashboard() {
  const [pageTitle, setPageTitle] = useState('Admin Dashboard')
  const [pendingKYCCount, setPendingKYCCount] = useState(0)
  const [openQualityCount, setOpenQualityCount] = useState(0)
  const { unreadCount } = useAuth()

  useEffect(() => {
    adminAPI.getStats()
      .then(res => {
        if (res.data?.pendingVerifications != null) {
          setPendingKYCCount(res.data.pendingVerifications)
        }
      })
      .catch(() => {})
    qualityAPI.adminGetDisputes({ status: 'open' })
      .then(res => {
        if (Array.isArray(res.data?.disputes)) {
          setOpenQualityCount(res.data.disputes.length)
        }
      })
      .catch(() => {})
  }, [])

  const navItems = [
    { to: '/admin/overview',         label: 'Dashboard',             icon: <LayoutDashboard size={18} />, exact: true },
    { to: '/admin/verifications',    label: 'Business Verification', icon: <ShieldCheck size={18} />, badge: pendingKYCCount },
    { to: '/admin/users',            label: 'Users',                 icon: <Users size={18} /> },
    { to: '/admin/listings',         label: 'Listings',              icon: <Package size={18} /> },
    { to: '/admin/auctions',         label: 'Auctions',              icon: <Gavel size={18} /> },
    { to: '/admin/transactions',     label: 'Transactions',          icon: <CreditCard size={18} /> },
    { to: '/admin/quality-disputes', label: 'Quality Disputes',      icon: <ShieldAlert size={18} />, badge: openQualityCount },
    { to: '/admin/reports',          label: 'Reports',               icon: <BarChart3 size={18} /> },
    { to: '/admin/settings',         label: 'Settings',              icon: <Settings size={18} /> },
  ]

  return (
    <DashboardLayout
      navItems={navItems}
      title={pageTitle}
      variant="admin"
    >
      <Routes>
        <Route index                element={<Navigate to="overview" replace />} />
        <Route path="overview"      element={<AdminOverview      setTitle={setPageTitle} />} />
        <Route path="verifications" element={<AdminVerifications setTitle={setPageTitle} />} />
        <Route path="users"         element={<AdminUsers         setTitle={setPageTitle} />} />
        <Route path="listings"      element={<AdminListings      setTitle={setPageTitle} />} />
        <Route path="auctions"      element={<AdminAuctions      setTitle={setPageTitle} />} />
        <Route path="transactions"     element={<AdminTransactions     setTitle={setPageTitle} />} />
        <Route path="quality-disputes" element={<AdminQualityDisputes  setTitle={setPageTitle} />} />
        <Route path="reports"          element={<AdminReports          setTitle={setPageTitle} />} />
        <Route path="settings"      element={<AdminSettings      setTitle={setPageTitle} />} />
        <Route path="notifications" element={<AdminNotifications setTitle={setPageTitle} />} />
        <Route path="profile"       element={<AdminProfile       setTitle={setPageTitle} />} />
        <Route path="*"             element={<Navigate to="overview" replace />} />
      </Routes>
    </DashboardLayout>
  )
}
