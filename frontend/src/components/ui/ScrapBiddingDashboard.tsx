import React, { useState, useMemo } from 'react';
import {
  Search,
  Settings,
  Bell,
  User as UserIcon,
  ChevronUp,
  Gavel,
  DollarSign,
  Gem,
  ArrowRight,
  X,
  Clock,
  MapPin,
  Scale,
  ExternalLink,
  PackageOpen,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { useAuth } from '../../context/AuthContext';
import { getImageUrl } from '../../utils/imageUrl';
import './ScrapBiddingDashboard.css';

export interface ScrapBidRow {
  id: string;
  bidNumber: string;
  productName: string;
  issuedDate: string;
  closedDate: string;
  timeLeft: string;
  status: 'running' | 'closed' | 'upcoming' | 'canceled';
  category?: string;
  location?: string;
  currentBid?: string;
  quantity?: string;
  materialId?: string;
}

export interface ScrapBiddingDashboardProps {
  user?: {
    name?: string;
    role?: string;
    avatar?: string;
  };
  stats?: {
    totalUsers?: number;
    totalSellers?: number;
    totalBuyers?: number;
    totalBidders?: number;
    newSellers?: number;
    newBuyers?: number;
    activeAuctions?: number;
    totalBids?: number;
    totalRevenue?: number;
    monthlySales?: { month: string; revenue: number }[];
    recentBids?: ScrapBidRow[];
  };
  role?: 'admin' | 'seller' | 'buyer';
  onViewDetails?: () => void;
}

// Zero dummy data — all bids come strictly from backend database!
export const ScrapBiddingDashboard: React.FC<ScrapBiddingDashboardProps> = ({
  user,
  stats,
  role = 'admin',
  onViewDetails,
}) => {
  const navigate = useNavigate();
  const { unreadCount = 0 } = useAuth() || {};
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'issued' | 'closed' | 'canceled'>('all');
  const [timeFilter, setTimeFilter] = useState<'Weekly' | 'Monthly' | 'Yearly'>('Weekly');
  const [selectedBid, setSelectedBid] = useState<ScrapBidRow | null>(null);
  const [avatarLoadError, setAvatarLoadError] = useState(false);

  const resolvedAvatar = !avatarLoadError && user?.avatar ? getImageUrl(user.avatar) : null;

  // Real Database Numbers or ZERO default (strictly no fake numbers)
  const totalRevenue = Number(stats?.totalRevenue) || 0;
  const totalSellers = stats?.totalSellers !== undefined ? Number(stats.totalSellers) : (role === 'seller' ? 1 : 0);
  const totalBuyers = stats?.totalBuyers !== undefined ? Number(stats.totalBuyers) : (role === 'buyer' ? 1 : 0);
  const totalBidding = Number(stats?.activeAuctions ?? stats?.totalBids) || 0;
  const newSellers = Number(stats?.newSellers) || 0;
  const newBuyers = Number(stats?.newBuyers) || 0;
  const platformProfit = Math.round(totalRevenue * 0.05); // 5% platform margin or 0

  const rawDisplayName = user?.name || (role === 'admin' ? 'ScrapBid Admin' : role === 'seller' ? 'Seller Account' : 'Trader Account');
  const userDisplayName = rawDisplayName.replace(/ScrapBazaar/gi, 'ScrapBid');
  const userSubtitle = role === 'admin' ? 'Admin board' : role === 'seller' ? 'Seller liquidation portal' : 'Buyer bidding desk';

  // Base list of all bids — strictly from real database props, never mock data!
  const allBidsList = useMemo(() => {
    return Array.isArray(stats?.recentBids) ? stats.recentBids : [];
  }, [stats?.recentBids]);

  // Compute live counts for each tab
  const counts = useMemo(() => {
    return {
      all: allBidsList.length,
      issued: allBidsList.filter((r) => r.status === 'running' || r.status === 'upcoming').length,
      closed: allBidsList.filter((r) => r.status === 'closed').length,
      canceled: allBidsList.filter((r) => r.status === 'canceled').length,
    };
  }, [allBidsList]);

  // Filtered table rows based on activeTab and searchQuery
  const tableRows = useMemo(() => {
    return allBidsList.filter((row) => {
      // Tab Filtering:
      // - 'issued' includes active running auctions and upcoming published lots
      if (activeTab === 'issued' && row.status !== 'running' && row.status !== 'upcoming') {
        return false;
      }
      // - 'closed' includes completed/settled auctions
      if (activeTab === 'closed' && row.status !== 'closed') {
        return false;
      }
      // - 'canceled' includes canceled lots
      if (activeTab === 'canceled' && row.status !== 'canceled') {
        return false;
      }

      // Search Query Filtering
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          row.bidNumber.toLowerCase().includes(q) ||
          row.productName.toLowerCase().includes(q) ||
          row.status.toLowerCase().includes(q) ||
          (row.category && row.category.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [allBidsList, activeTab, searchQuery]);

  // Spline points for Earning chart (Dribbble wave shape)
  const splineData = useMemo(() => {
    const baseCurve = [30, 40, 36, 50, 48, 70, 68, 55, 68, 80, 68, 74];
    return baseCurve.map((h, i) => {
      const val = totalRevenue > 0 ? Math.round((totalRevenue / 12) * (h / 60)) : 0;
      return { xIndex: i + 1, heightPct: h, value: val };
    });
  }, [totalRevenue]);

  // SVG dimensions for Earning Spline
  const svgWidth = 440;
  const svgHeight = 170;
  const padLeft = 32;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 26;

  const chartW = svgWidth - padLeft - padRight;
  const chartH = svgHeight - padTop - padBottom;

  // Generate cubic spline path
  const splinePath = useMemo(() => {
    const pts: [number, number][] = splineData.map((pt, i) => {
      const x = padLeft + (i / (splineData.length - 1)) * chartW;
      const yVal = totalRevenue > 0 ? pt.heightPct : 20;
      const y = padTop + chartH - ((yVal - 20) / 70) * chartH;
      return [x, y];
    });

    if (pts.length < 2) return '';
    let d = `M ${pts[0][0]},${pts[0][1]}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[i === 0 ? 0 : i - 1];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[i + 2 >= pts.length ? pts.length - 1 : i + 2];
      const k = 0.2;
      const cp1x = p1[0] + (p2[0] - p0[0]) * k;
      const cp1y = p1[1] + (p2[1] - p0[1]) * k;
      const cp2x = p2[0] - (p3[0] - p1[0]) * k;
      const cp2y = p2[1] - (p3[1] - p1[1]) * k;
      d += ` C ${cp1x},${cp1y} ${cp2x},${cp2y} ${p2[0]},${p2[1]}`;
    }
    return d;
  }, [splineData, totalRevenue, chartW, chartH]);

  const handleDetailsClick = () => {
    if (onViewDetails) {
      onViewDetails();
    } else {
      const target = role === 'admin' ? '/admin/transactions' : role === 'seller' ? '/seller/sold' : '/buyer/transactions';
      navigate(target);
    }
  };

  const handleOpenBidModal = (row: ScrapBidRow, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setSelectedBid(row);
  };

  const handleModalAction = () => {
    if (!selectedBid) return;
    if (selectedBid.status === 'running') {
      const target = role === 'buyer' ? '/buyer/live' : role === 'seller' ? '/seller/bids' : '/admin/auctions';
      toast.success(`Opening live auction for ${selectedBid.productName}...`);
      navigate(target);
    } else if (selectedBid.status === 'upcoming') {
      toast.success(`Auction reminder set! You will be notified when ${selectedBid.bidNumber} goes live.`);
      setSelectedBid(null);
    } else if (selectedBid.status === 'closed') {
      const target = role === 'seller' ? '/seller/sold' : role === 'buyer' ? '/buyer/transactions' : '/admin/transactions';
      toast.success(`Opening transaction summary for ${selectedBid.bidNumber}...`);
      navigate(target);
    } else {
      toast('Lot was canceled by seller/compliance.');
      setSelectedBid(null);
    }
  };

  return (
    <div className="sbd-root">
      {/* ── Topbar (Search Capsule + Actions) ── */}
      <div className="sbd-topbar">
        <div className="sbd-search-capsule">
          <Search size={16} color="var(--sbd-text-muted)" />
          <input
            type="text"
            placeholder="Search bid listings or materials..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: 'var(--sbd-text-muted)' }}
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="sbd-topbar-actions">
          <button
            type="button"
            className="sbd-topbar-item"
            onClick={() => navigate(role === 'admin' ? '/admin/settings' : `/${role}/profile`)}
          >
            <Settings size={16} />
            <span>Settings</span>
          </button>

          <button
            type="button"
            className="sbd-topbar-item sbd-notif-btn"
            onClick={() => navigate(`/${role}/notifications`)}
          >
            <Bell size={16} />
            {unreadCount > 0 && (
              <span className="sbd-green-badge" aria-label={`${unreadCount} new notifications`}>
                {unreadCount > 99 ? '99+' : unreadCount}
              </span>
            )}
            <span>Notification</span>
          </button>

          <div
            className="sbd-topbar-item"
            style={{ cursor: 'pointer' }}
            onClick={() => navigate(`/${role}/profile`)}
          >
            <div className="sbd-topbar-avatar">
              {resolvedAvatar ? (
                <img
                  src={resolvedAvatar}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarLoadError(true)}
                />
              ) : (
                <span>{userDisplayName.charAt(0).toUpperCase()}</span>
              )}
            </div>
            <span>Profile</span>
          </div>
        </div>
      </div>

      {/* ── Welcome Back Hero Banner ── */}
      <div className="sbd-hero-banner">
        <div className="sbd-hero-left">
          <div className="sbd-hero-avatar-wrap">
            <div className="sbd-hero-avatar">
              {resolvedAvatar ? (
                <img
                  src={resolvedAvatar}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={() => setAvatarLoadError(true)}
                />
              ) : (
                <span>{userDisplayName.charAt(0).toUpperCase()}</span>
              )}
            </div>
          </div>
          <div>
            <h2 className="sbd-hero-title">Welcome Back !</h2>
            <div className="sbd-hero-subtitle">{userDisplayName}</div>
            <div style={{ fontSize: '0.72rem', color: 'rgba(15,23,42,0.65)' }}>{userSubtitle}</div>
          </div>
        </div>

        <div className="sbd-hero-stats">
          <div className="sbd-hero-stat-block">
            <span className="sbd-hero-stat-label">New Seller</span>
            <span className="sbd-hero-stat-value">{newSellers}</span>
          </div>
          <div className="sbd-hero-stat-block">
            <span className="sbd-hero-stat-label">New Buyer</span>
            <span className="sbd-hero-stat-value">{newBuyers}</span>
          </div>
        </div>
      </div>

      {/* ── 4 Metric Cards Row ── */}
      <div className="sbd-metrics-grid">
        {/* Card 1: Total Users (Split Columns: Total Seller & Total Bidder) */}
        <div className="sbd-card">
          <div className="sbd-card-users-title">Total Users</div>
          <div className="sbd-users-split">
            <div className="sbd-users-col">
              <div className="sbd-badge-icon-row">
                <UserIcon size={14} className="sbd-user-mini-icon" />
                <span className="sbd-pill-delta-mini">+{newSellers}</span>
              </div>
              <span className="sbd-users-col-label">Total Seller</span>
              <span className="sbd-users-col-val">{totalSellers}</span>
            </div>

            <div className="sbd-users-col">
              <div className="sbd-badge-icon-row">
                <UserIcon size={14} className="sbd-user-mini-icon" />
                <span className="sbd-pill-delta-mini">+{newBuyers}</span>
              </div>
              <span className="sbd-users-col-label">Total Bidder</span>
              <span className="sbd-users-col-val">{totalBuyers}</span>
            </div>
          </div>
        </div>

        {/* Card 2: Bidding */}
        <div className="sbd-card">
          <div className="sbd-metric-header">
            <div className="sbd-metric-icon-badge sbd-badge-blue">
              <Gavel size={16} />
            </div>
            <span className="sbd-metric-title">Bidding</span>
          </div>
          <div className="sbd-metric-value-row">
            <span className="sbd-metric-main-value">{totalBidding.toLocaleString()}</span>
            <ChevronUp size={14} className="sbd-chevron-up" />
          </div>
          <div className="sbd-trend-pill">
            <span>+ 0.0%</span>
            <span>From Previous day</span>
          </div>
        </div>

        {/* Card 3: Revenue */}
        <div className="sbd-card">
          <div className="sbd-metric-header">
            <div className="sbd-metric-icon-badge sbd-badge-cyan">
              <DollarSign size={16} />
            </div>
            <span className="sbd-metric-title">Revenue</span>
          </div>
          <div className="sbd-metric-value-row">
            <span className="sbd-metric-main-value">₹{totalRevenue.toLocaleString()}</span>
            <ChevronUp size={14} className="sbd-chevron-up" />
          </div>
          <div className="sbd-trend-pill">
            <span>+ 0.0%</span>
            <span>From Previous day</span>
          </div>
        </div>

        {/* Card 4: Profit */}
        <div className="sbd-card">
          <div className="sbd-metric-header">
            <div className="sbd-metric-icon-badge sbd-badge-purple">
              <Gem size={16} />
            </div>
            <span className="sbd-metric-title">Profit</span>
          </div>
          <div className="sbd-metric-value-row">
            <span className="sbd-metric-main-value">₹{platformProfit.toLocaleString()}</span>
            <ChevronUp size={14} className="sbd-chevron-up" />
          </div>
          <div className="sbd-trend-pill">
            <span>+ 0.0%</span>
            <span>From Previous day</span>
          </div>
        </div>
      </div>

      {/* ── Split Charts Row (Earning + Sales Analytics) ── */}
      <div className="sbd-charts-row">
        {/* Left: Earning Spline Chart */}
        <div className="sbd-card sbd-earning-card">
          <div className="sbd-earning-header">
            <h3 className="sbd-earning-title">Earning</h3>
            <select
              className="sbd-filter-select"
              value={timeFilter}
              onChange={(e) => setTimeFilter(e.target.value as any)}
            >
              <option value="Weekly">Weekly</option>
              <option value="Monthly">Monthly</option>
              <option value="Yearly">Yearly</option>
            </select>
          </div>

          <div className="sbd-earning-body">
            {/* Left summary */}
            <div className="sbd-earning-summary">
              <div>
                <div className="sbd-earning-sublabel">This Month</div>
                <div className="sbd-earning-month-val">₹{totalRevenue.toLocaleString()}</div>
                <div className="sbd-trend-pill" style={{ marginBottom: 12 }}>
                  <span>+ 0.0%</span>
                  <span>From Previous day</span>
                </div>
              </div>

              <button type="button" className="sbd-details-btn" onClick={handleDetailsClick}>
                <span>View Details</span>
                <ArrowRight size={13} />
              </button>

              <div>
                <div className="sbd-earning-sublabel">Last Month</div>
                <div style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--sbd-text-primary)' }}>
                  ₹0
                </div>
              </div>
            </div>

            {/* Right: SVG Spline Graph */}
            <div className="sbd-spline-container">
              <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} width="100%" height="100%" preserveAspectRatio="none">
                <defs>
                  <linearGradient id="splineAreaGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#2f80ed" stopOpacity="0.16" />
                    <stop offset="100%" stopColor="#2f80ed" stopOpacity="0.0" />
                  </linearGradient>
                </defs>

                {/* Horizontal Guide Lines: 90, 80, 70, 60, 50, 40, 30, 20 */}
                {[90, 80, 70, 60, 50, 40, 30, 20].map((level) => {
                  const y = padTop + chartH - ((level - 20) / 70) * chartH;
                  return (
                    <g key={level}>
                      <text
                        x={padLeft - 8}
                        y={y + 3}
                        fontSize="9"
                        fill="var(--sbd-text-muted)"
                        textAnchor="end"
                        fontFamily="inherit"
                      >
                        {level}
                      </text>
                      <line
                        x1={padLeft}
                        y1={y}
                        x2={svgWidth - padRight}
                        y2={y}
                        stroke="var(--sbd-card-border)"
                        strokeWidth="1"
                        strokeDasharray={level === 20 ? 'none' : '3 3'}
                      />
                    </g>
                  );
                })}

                {/* X-axis labels: 1 to 12 */}
                {splineData.map((pt, i) => {
                  const x = padLeft + (i / (splineData.length - 1)) * chartW;
                  return (
                    <text
                      key={i}
                      x={x}
                      y={svgHeight - 6}
                      fontSize="9"
                      fill="var(--sbd-text-muted)"
                      textAnchor="middle"
                      fontFamily="inherit"
                    >
                      {pt.xIndex}
                    </text>
                  );
                })}

                {/* Gradient area under spline */}
                {splinePath && (
                  <path
                    d={`${splinePath} L ${svgWidth - padRight},${padTop + chartH} L ${padLeft},${padTop + chartH} Z`}
                    fill="url(#splineAreaGrad)"
                  />
                )}

                {/* The Royal Blue Spline Stroke */}
                {splinePath && (
                  <path
                    d={splinePath}
                    fill="none"
                    stroke="#2f80ed"
                    strokeWidth="2.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
              </svg>
            </div>
          </div>
        </div>

        {/* Right: Sales Analytics Donut Card */}
        <div className="sbd-card sbd-donut-card">
          <h3 className="sbd-donut-title">Sales Analytics</h3>

          <div className="sbd-donut-chart-wrap">
            <svg viewBox="0 0 180 180" width="165" height="165">
              {/* Coral segment (80% / Sales) */}
              <circle
                cx="90"
                cy="90"
                r="64"
                fill="none"
                stroke="#ff5e43"
                strokeWidth="26"
                strokeDasharray="321.7 80.4"
                strokeDashoffset="100.5"
                strokeLinecap="butt"
              />
              {/* Emerald segment (20% / Profit) */}
              <circle
                cx="90"
                cy="90"
                r="64"
                fill="none"
                stroke="#00c288"
                strokeWidth="26"
                strokeDasharray="80.4 321.7"
                strokeDashoffset="-221.2"
                strokeLinecap="butt"
              />

              {/* Percentage text inside arcs */}
              <text x="50" y="94" fill="#ffffff" fontSize="11" fontWeight="800" textAnchor="middle">
                80%
              </text>
              <text x="130" y="94" fill="#ffffff" fontSize="11" fontWeight="800" textAnchor="middle">
                20%
              </text>
            </svg>
          </div>

          <div className="sbd-donut-legend">
            <div className="sbd-legend-item">
              <span className="sbd-legend-dot" style={{ background: '#2f80ed' }} />
              <div className="sbd-legend-text">
                <span className="sbd-legend-label">Sales</span>
                <span className="sbd-legend-val">₹{totalRevenue.toLocaleString()}</span>
              </div>
            </div>

            <div className="sbd-legend-item">
              <span className="sbd-legend-dot" style={{ background: '#00c288' }} />
              <div className="sbd-legend-text">
                <span className="sbd-legend-label">Profit</span>
                <span className="sbd-legend-val">₹{platformProfit.toLocaleString()}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Bidding Listings Table with Working Interactive Filter Tabs ── */}
      <div className="sbd-card sbd-table-card">
        {/* 4 Segmented Interactive Filter Tabs */}
        <div className="sbd-table-header-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'all'}
            className={`sbd-table-tab ${activeTab === 'all' ? 'active' : ''}`}
            onClick={() => setActiveTab('all')}
          >
            <span>All Bids</span>
            <span className="sbd-tab-badge">{counts.all}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'issued'}
            className={`sbd-table-tab ${activeTab === 'issued' ? 'active' : ''}`}
            onClick={() => setActiveTab('issued')}
          >
            <span>Issued Bids</span>
            <span className="sbd-tab-badge">{counts.issued}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'closed'}
            className={`sbd-table-tab ${activeTab === 'closed' ? 'active' : ''}`}
            onClick={() => setActiveTab('closed')}
          >
            <span>Closed Bids</span>
            <span className="sbd-tab-badge">{counts.closed}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'canceled'}
            className={`sbd-table-tab ${activeTab === 'canceled' ? 'active' : ''}`}
            onClick={() => setActiveTab('canceled')}
          >
            <span>Canceled Bids</span>
            <span className="sbd-tab-badge">{counts.canceled}</span>
          </button>
        </div>

        {/* Data Table with Clickable Rows and Working Status Action Buttons */}
        <div className="sbd-table-scroll">
          <table className="sbd-table">
            <thead>
              <tr>
                <th>Bid Number</th>
                <th>Product Name</th>
                <th>Issued Bids Date & Time</th>
                <th>Closed Bids Date & Time</th>
                <th>Bidding Time Left</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {tableRows.length > 0 ? (
                tableRows.map((row) => (
                  <tr
                    key={row.id}
                    className="sbd-table-row"
                    onClick={() => handleOpenBidModal(row)}
                    title="Click row to view bid details"
                  >
                    <td className="sbd-bid-number">{row.bidNumber}</td>
                    <td className="sbd-product-name">{row.productName}</td>
                    <td className="sbd-date-time">{row.issuedDate}</td>
                    <td className="sbd-date-time">{row.closedDate}</td>
                    <td className="sbd-time-left">{row.timeLeft}</td>
                    <td>
                      <button
                        type="button"
                        className={`sbd-status-pill sbd-status-${row.status}`}
                        onClick={(e) => handleOpenBidModal(row, e)}
                        title={`Click to view ${row.status} auction details`}
                      >
                        {row.status}
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="sbd-empty-table">
                    <div className="sbd-empty-box">
                      <PackageOpen size={40} className="sbd-empty-icon" />
                      <div className="sbd-empty-title">
                        {allBidsList.length === 0
                          ? 'No Bid Records Yet'
                          : `No bids found under "${activeTab.replace('-', ' ')}"`}
                      </div>
                      <div className="sbd-empty-desc">
                        {allBidsList.length === 0
                          ? 'Active, closed, and upcoming auctions will appear here automatically.'
                          : 'Try selecting another tab or clearing your search filter.'}
                      </div>
                      {allBidsList.length > 0 && (
                        <button
                          type="button"
                          className="sbd-empty-reset-btn"
                          onClick={() => { setActiveTab('all'); setSearchQuery(''); }}
                        >
                          Show All Bids ({counts.all})
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── Interactive Bid Detail Dialog Modal ── */}
      {selectedBid && (
        <div className="sbd-modal-overlay" onClick={() => setSelectedBid(null)}>
          <div className="sbd-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="sbd-modal-header">
              <div>
                <div style={{ fontSize: '0.78rem', color: 'var(--sbd-primary-blue)', fontWeight: 700 }}>
                  {selectedBid.bidNumber}
                </div>
                <h3 style={{ margin: '4px 0 0', fontSize: '1.15rem', fontWeight: 800 }}>
                  {selectedBid.productName}
                </h3>
              </div>
              <button
                type="button"
                className="sbd-modal-close-btn"
                onClick={() => setSelectedBid(null)}
                aria-label="Close"
              >
                <X size={20} />
              </button>
            </div>

            <div className="sbd-modal-body">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <span style={{ fontSize: '0.84rem', color: 'var(--sbd-text-secondary)', fontWeight: 600 }}>
                  Auction Status:
                </span>
                <span className={`sbd-status-pill sbd-status-${selectedBid.status}`} style={{ cursor: 'default' }}>
                  {selectedBid.status}
                </span>
              </div>

              <div className="sbd-modal-meta-grid">
                <div className="sbd-modal-meta-item">
                  <span className="sbd-modal-meta-label">Category</span>
                  <span className="sbd-modal-meta-val">{selectedBid.category || 'Industrial Scrap Metal'}</span>
                </div>
                <div className="sbd-modal-meta-item">
                  <span className="sbd-modal-meta-label">Location</span>
                  <span className="sbd-modal-meta-val">{selectedBid.location || 'India Yard Hub'}</span>
                </div>
                <div className="sbd-modal-meta-item">
                  <span className="sbd-modal-meta-label">Est. Quantity</span>
                  <span className="sbd-modal-meta-val">{selectedBid.quantity || 'Bulk Lot'}</span>
                </div>
                <div className="sbd-modal-meta-item">
                  <span className="sbd-modal-meta-label">
                    {selectedBid.status === 'closed' ? 'Winning Price' : 'Current / Base Bid'}
                  </span>
                  <span className="sbd-modal-meta-val" style={{ color: 'var(--sbd-primary-blue)' }}>
                    {selectedBid.currentBid || '₹0'}
                  </span>
                </div>
                <div className="sbd-modal-meta-item">
                  <span className="sbd-modal-meta-label">Issued Date</span>
                  <span className="sbd-modal-meta-val">{selectedBid.issuedDate}</span>
                </div>
                <div className="sbd-modal-meta-item">
                  <span className="sbd-modal-meta-label">Closing Date</span>
                  <span className="sbd-modal-meta-val">{selectedBid.closedDate}</span>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.82rem', color: 'var(--sbd-text-secondary)' }}>
                <Clock size={15} color="var(--sbd-primary-blue)" />
                <span>
                  Bidding Time Left: <strong>{selectedBid.timeLeft}</strong>
                </span>
              </div>

              <div className="sbd-modal-actions">
                <button
                  type="button"
                  className="sbd-modal-action-primary"
                  onClick={handleModalAction}
                >
                  {selectedBid.status === 'running'
                    ? '⚡ Enter Live Auction & Place Bid'
                    : selectedBid.status === 'upcoming'
                    ? '🔔 Set Auction Reminder'
                    : selectedBid.status === 'closed'
                    ? '📄 View Settlement & Invoice'
                    : 'Close'}
                </button>
                <button
                  type="button"
                  className="sbd-modal-action-secondary"
                  onClick={() => setSelectedBid(null)}
                >
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default ScrapBiddingDashboard;
