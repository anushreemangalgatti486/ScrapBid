import React, { useState, useEffect, useRef } from 'react'
import { NavLink, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { useTheme } from '../../context/ThemeContext'
import { LogOut, Sun, Moon, Menu, X, Bell, Search, ChevronRight, Recycle, Leaf, User, LayoutDashboard } from 'lucide-react'
import { SketchTabs } from '../ui/SketchTabs'
import toast from 'react-hot-toast'
import { getImageUrl } from '../../utils/imageUrl'
import './DashboardLayout.css'

/**
 * DashboardLayout
 *
 * navItems  – sidebar links array
 * title     – current page title
 * tabItems  – optional Array<{ value, label, icon }>
 * onTabChange – called when user clicks a tab
 * children  – page content
 * variant   – layout styling variant, e.g. "seller"
 */
export default function DashboardLayout({
  navItems,
  children,
  title,
  tabItems,
  onTabChange,
  variant,
}) {
  const { user, logout, unreadCount } = useAuth()
  const { theme, toggleTheme } = useTheme()
  const navigate = useNavigate()
  const location = useLocation()
  const [collapsed, setCollapsed] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const userMenuRef = useRef(null)

  useEffect(() => {
    const handleOutside = (e) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target)) {
        setUserMenuOpen(false)
      }
    }
    const handleEsc = (e) => {
      if (e.key === 'Escape') setUserMenuOpen(false)
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('touchstart', handleOutside)
    document.addEventListener('keydown', handleEsc)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('touchstart', handleOutside)
      document.removeEventListener('keydown', handleEsc)
    }
  }, [])

  const isSeller = variant === 'seller' || location.pathname.startsWith('/seller')
  const isAdmin = variant === 'admin' || location.pathname.startsWith('/admin')
  const isBuyer = variant === 'buyer' || location.pathname.startsWith('/buyer')
  const isGreenTheme = isSeller || isAdmin || isBuyer

  const handleLogout = () => {
    setUserMenuOpen(false)
    setMobileOpen(false)
    navigate('/', { replace: true })
    logout()
  }

  const handleSearchSubmit = (e) => {
    if (e.key === 'Enter' && searchQuery.trim()) {
      if (isAdmin) {
        navigate(`/admin/users?search=${encodeURIComponent(searchQuery.trim())}`)
      } else if (isSeller) {
        navigate(`/seller/materials?search=${encodeURIComponent(searchQuery.trim())}`)
      } else if (isBuyer) {
        navigate(`/buyer/explore?search=${encodeURIComponent(searchQuery.trim())}`)
      }
    }
  }

  // Derive active tab value from URL segment when tabItems is provided
  const pathSegment = location.pathname.split('/').filter(Boolean).pop()
  const activeTab = tabItems
    ? (tabItems.find(t => t.value === pathSegment)?.value ?? tabItems[0]?.value)
    : null

  // Role-adapted quick tabs for the mobile-only bottom navigation bar (desktop CSS hides this completely)
  const bottomNavPaths = isAdmin
    ? ['/admin/overview', '/admin/verifications', '/admin/users', '/admin/transactions']
    : isSeller
      ? ['/seller/overview', '/seller/add', '/seller/bids', '/seller/transactions']
      : ['/buyer/overview', '/buyer/explore', '/buyer/bids', '/buyer/transactions']

  const shortLabels = {
    '/seller/overview': 'Home',
    '/seller/add': 'Add',
    '/seller/bids': 'Live Bids',
    '/seller/transactions': 'Orders',
    '/buyer/overview': 'Home',
    '/buyer/explore': 'Explore',
    '/buyer/bids': 'My Bids',
    '/buyer/transactions': 'Orders',
    '/admin/overview': 'Home',
    '/admin/verifications': 'KYC',
    '/admin/users': 'Users',
    '/admin/transactions': 'Deals',
  }

  const mobileBottomItems = bottomNavPaths
    .map(target => navItems.find(item => !item.divider && item.to === target))
    .filter(Boolean)

  const handleTabChange = (value) => {
    if (onTabChange) {
      onTabChange(value)
    } else if (tabItems) {
      const parts = location.pathname.split('/').filter(Boolean)
      parts[parts.length - 1] = value
      navigate('/' + parts.join('/'))
    }
  }

  return (
    <div className={`dash-layout ${isGreenTheme ? 'seller-layout' : ''} ${isAdmin ? 'admin-layout' : ''} ${collapsed ? 'collapsed' : ''}`}>
      {/* ── Sidebar ── */}
      <aside className={`dash-sidebar ${mobileOpen ? 'mobile-open' : ''}`}>
        <div className="dash-sidebar-header">
          {!collapsed && (
            <div className="dash-logo">
              {isGreenTheme ? (
                <div className="seller-brand-wrap">
                  <div className="seller-logo-icon">
                    <Recycle size={22} className="seller-recycle-icon" />
                  </div>
                  <div className="seller-brand-text">
                    <span className="logo-name">ScrapBid</span>
                    <span className="logo-tagline">Recycle · Trade · Grow</span>
                  </div>
                </div>
              ) : (
                <>
                  <div className="logo-mark">SB</div>
                  <span className="logo-name">ScrapBid</span>
                </>
              )}
            </div>
          )}
          <button
            className="dash-collapse-btn"
            onClick={() => { setCollapsed(c => !c); setMobileOpen(false) }}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <Menu size={18} /> : <X size={18} />}
          </button>
        </div>

        <nav className="dash-nav" aria-label="Dashboard navigation">
          {navItems.map(item => {
            if (item.divider) {
              return (
                <div key={item.label} className="dash-nav-divider">
                  {!collapsed && <span>{item.label}</span>}
                </div>
              )
            }

            const isNotification = item.to?.includes('notifications') || item.label?.toLowerCase().includes('notification')
            const count = isNotification && unreadCount > 0 ? unreadCount : item.badge

            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.exact}
                className={({ isActive }) => `dash-nav-link ${isActive ? 'active' : ''}`}
                onClick={() => setMobileOpen(false)}
                title={collapsed ? `${item.label}${count ? ` (${count})` : ''}` : undefined}
              >
                <span className="dash-nav-icon">
                  {item.icon}
                  {collapsed && count != null && count > 0 && (
                    <span className="dash-nav-icon-badge" aria-label={`${count} items`} />
                  )}
                </span>
                {!collapsed && <span className="dash-nav-label">{item.label}</span>}
                {!collapsed && count != null && count > 0 && (
                  <span
                    className={`dash-nav-badge ${isGreenTheme ? 'dash-badge-red' : isNotification ? 'dash-badge-green' : ''}`}
                    aria-label={`${count} items`}
                  >
                    {count > 99 ? '99+' : count}
                  </span>
                )}
                {!collapsed && isGreenTheme && (
                  <ChevronRight size={14} className="dash-nav-arrow" />
                )}
              </NavLink>
            )
          })}
        </nav>

        {/* Promotional Green Card in Sidebar */}
        {!collapsed && isGreenTheme && (
          <div className="go-green-card">
            <div className="ggc-icon-wrap">
              <Leaf size={18} />
            </div>
            <div className="ggc-text">
              <strong>{isAdmin ? 'Together for a Greener Tomorrow' : 'Go Green Together'}</strong>
              <span>{isAdmin ? 'Reduce · Reuse · Recycle' : 'Turn Scrap into a Sustainable Future'}</span>
            </div>
          </div>
        )}

        {/* User info at bottom */}
        <div className="dash-sidebar-footer">
          {!collapsed && (
            <div className="dash-user-info" onClick={() => navigate(user?.role ? `/${user.role}/profile` : '/')} style={{ cursor: 'pointer' }}>
              <div className="dash-avatar" style={{ overflow: 'hidden' }}>
                {user?.avatar ? (
                  <img
                    src={getImageUrl(user.avatar)}
                    alt={user.name}
                    referrerPolicy="no-referrer"
                    onError={(e) => { e.currentTarget.style.display = 'none' }}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : null}
                <span>{user?.name?.charAt(0) || (isAdmin ? 'A' : isSeller ? 'S' : isBuyer ? 'B' : 'U')}</span>
              </div>
              <div className="dash-user-details">
                <div className="dash-user-name">{isAdmin ? (user?.name || 'Admin') : user?.name?.replace(/ScrapBazaar/gi, 'ScrapBid')}</div>
                <div className="dash-user-role">{isAdmin ? 'Super Admin' : isSeller ? 'Seller' : isBuyer ? 'Buyer' : user?.role}</div>
              </div>
            </div>
          )}
          <button className="dash-logout-btn" onClick={handleLogout} title="Logout">
            <LogOut size={16} />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>
      </aside>

      {/* Mobile overlay */}
      {mobileOpen && (
        <div className="dash-overlay" onClick={() => setMobileOpen(false)} />
      )}

      {/* ── Main area ── */}
      <div className="dash-main">
        {/* Top bar */}
        <header className="dash-topbar">
          <div className="dash-topbar-left">
            <button
              className="dash-mobile-menu-btn"
              onClick={() => setMobileOpen(o => !o)}
              aria-label="Open navigation"
            >
              <Menu size={20} />
            </button>

            {isGreenTheme ? (
              <div className="seller-topbar-search">
                <Search size={16} className="seller-search-icon" />
                <input
                  type="text"
                  placeholder={isAdmin ? 'Search users, listings, or businesses...' : 'Search for scrap materials...'}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={handleSearchSubmit}
                />
              </div>
            ) : tabItems ? (
              /* ── Sketch tabs replace the plain h1 ── */
              <SketchTabs
                tabs={tabItems}
                value={activeTab}
                onValueChange={handleTabChange}
                panelless
                className="dash-header-tabs"
              />
            ) : (
              /* ── Breadcrumb trail & page title ── */
              <div className="dash-breadcrumb-trail">
                <span className="dash-breadcrumb-portal">
                  {location.pathname.startsWith('/buyer') ? 'Buyer' : location.pathname.startsWith('/seller') ? 'Seller' : 'Admin'}
                </span>
                <span className="dash-breadcrumb-sep">/</span>
                <h1 className="dash-page-title" aria-label={title}>{title}</h1>
              </div>
            )}
          </div>

          <div className="dash-topbar-right">
            <button
              className="btn btn-ghost btn-icon"
              onClick={toggleTheme}
              aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
            >
              {theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
            </button>
            <button
              className="btn btn-ghost btn-icon notification-btn"
              aria-label="Notifications"
              onClick={() => navigate(user?.role ? `/${user.role}/notifications` : '/')}
              title="Notifications"
            >
              <Bell size={17} />
              {unreadCount > 0 && (
                <span className="notif-dot notif-dot-red" aria-label={`${unreadCount} unread`}>
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </button>
            <div className="dash-topbar-user-wrap" ref={userMenuRef}>
              <button
                type="button"
                className="dash-topbar-user"
                onClick={() => setUserMenuOpen((o) => !o)}
                aria-expanded={userMenuOpen}
                aria-haspopup="menu"
                aria-label="Account menu"
              >
                <div className="dash-avatar sm" style={{ overflow: 'hidden' }}>
                  {user?.avatar ? (
                    <img
                      src={getImageUrl(user.avatar)}
                      alt={user.name}
                      referrerPolicy="no-referrer"
                      onError={(e) => { e.currentTarget.style.display = 'none' }}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  ) : null}
                  <span>{user?.name?.charAt(0) || (isAdmin ? 'A' : isSeller ? 'S' : isBuyer ? 'B' : 'U')}</span>
                </div>
                <span className="dash-topbar-username">{user?.name ? user.name.split(' ')[0] : (isAdmin ? 'Admin' : isBuyer ? 'Buyer' : 'Seller')}</span>
                <ChevronRight
                  size={13}
                  style={{
                    transform: userMenuOpen ? 'rotate(-90deg)' : 'rotate(90deg)',
                    color: 'var(--text-muted)',
                    transition: 'transform 0.2s ease',
                  }}
                />
              </button>

              {userMenuOpen && (
                <div className="dash-topbar-dropdown" role="menu">
                  <div className="dash-topbar-dropdown-header">
                    <div className="dash-topbar-dropdown-name">{user?.name || (isAdmin ? 'Admin' : isSeller ? 'Seller' : 'Buyer')}</div>
                    <div className="dash-topbar-dropdown-role">{isAdmin ? 'Administrator' : isSeller ? 'Seller Account' : 'Buyer Account'}</div>
                  </div>
                  <div className="dash-topbar-dropdown-divider" />
                  <button
                    type="button"
                    className="dash-topbar-dropdown-item"
                    role="menuitem"
                    onClick={() => {
                      setUserMenuOpen(false)
                      navigate(user?.role ? `/${user.role}/overview` : '/')
                    }}
                  >
                    <LayoutDashboard size={15} /> Dashboard
                  </button>
                  <button
                    type="button"
                    className="dash-topbar-dropdown-item"
                    role="menuitem"
                    onClick={() => {
                      setUserMenuOpen(false)
                      navigate(user?.role ? `/${user.role}/profile` : '/')
                    }}
                  >
                    <User size={15} /> My Profile
                  </button>
                  <div className="dash-topbar-dropdown-divider" />
                  <button
                    type="button"
                    className="dash-topbar-dropdown-item danger"
                    role="menuitem"
                    onClick={handleLogout}
                  >
                    <LogOut size={15} /> Logout
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="dash-content">
          {children}
        </main>
      </div>

      {/* Dedicated mobile-only role-adapted bottom navigation (hidden on >768px) */}
      <nav className="mobile-bottom-nav" aria-label="Mobile dashboard navigation">
        {mobileBottomItems.map((item) => {
          const count = item.badge
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.exact}
              className={({ isActive }) => `mobile-bottom-item ${isActive ? 'active' : ''}`}
              onClick={() => setMobileOpen(false)}
            >
              <span className="mobile-bottom-icon">
                {item.icon}
                {count != null && count > 0 && (
                  <span className="mobile-bottom-badge">{count > 99 ? '99+' : count}</span>
                )}
              </span>
              <span className="mobile-bottom-label">{shortLabels[item.to] || item.label}</span>
            </NavLink>
          )
        })}
        <button
          type="button"
          className={`mobile-bottom-item ${mobileOpen ? 'active' : ''}`}
          onClick={() => setMobileOpen((o) => !o)}
          aria-expanded={mobileOpen}
          aria-label="Open full navigation menu"
        >
          <span className="mobile-bottom-icon">
            {mobileOpen ? <X size={18} /> : <Menu size={18} />}
            {unreadCount > 0 && !mobileOpen && <span className="mobile-bottom-dot" />}
          </span>
          <span className="mobile-bottom-label">{mobileOpen ? 'Close' : 'More'}</span>
        </button>
      </nav>
    </div>
  )
}
// Clean verified ScrapBid layout

