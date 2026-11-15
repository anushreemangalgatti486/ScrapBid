import React, { useEffect, useState, useMemo, useRef, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Gavel,
  Trophy,
  AlertTriangle,
  CheckCircle2,
  Search,
  Filter,
  ArrowUpDown,
  RotateCw,
  Clock,
  Sparkles,
  Zap,
} from 'lucide-react';
import { io } from 'socket.io-client';
import toast from 'react-hot-toast';
import { bidsAPI, transactionsAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import AuctionBidCard from './AuctionBidCard';
import PlaceBidModal from './PlaceBidModal';
import EmptyBidsState from './EmptyBidsState';
import './BuyerMyBids.css';

const SOCKET_URL = import.meta.env.VITE_API_URL
  ? import.meta.env.VITE_API_URL.replace('/api', '')
  : 'http://localhost:5002';

export default function BuyerMyBids({ setTitle, won = false }) {
  useEffect(() => {
    setTitle(won ? 'Won Auctions' : 'My Bids');
  }, [setTitle, won]);

  const { user } = useAuth();
  const [bids, setBids] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(new Date());

  // Search & Filtering State
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState(won ? 'won' : 'all');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sortBy, setSortBy] = useState('newest');

  // Modal State
  const [rebidMaterial, setRebidMaterial] = useState(null);
  const [rebidCurrentAmount, setRebidCurrentAmount] = useState(0);

  // Socket reference & latest bids ref
  const socketRef = useRef(null);
  const bidsRef = useRef([]);
  useEffect(() => {
    bidsRef.current = bids;
  }, [bids]);

  // ── Fetch Bids from Backend ──
  const fetchBids = useCallback(async (isManualRefresh = false) => {
    if (isManualRefresh) setRefreshing(true);
    try {
      const [bidsRes, txnsRes] = await Promise.allSettled([
        bidsAPI.getMyBids(),
        transactionsAPI.getMine(),
      ]);

      const rawBids = bidsRes.status === 'fulfilled' ? (bidsRes.value.data?.bids || []) : [];
      const txns = txnsRes.status === 'fulfilled'
        ? (txnsRes.value.data?.transactions || txnsRes.value.data || [])
        : [];

      // Index transactions by material ID (preferring full reconciled transactions)
      const txnMap = new Map();
      txns.forEach(t => {
        const matId = t.material?._id || t.material;
        if (matId) {
          const key = String(matId);
          if (!txnMap.has(key) || t.reconciled?.isCompleted) {
            txnMap.set(key, t);
          }
        }
      });

      // Consolidate bids by Material ID so that each auction lot shows the buyer's highest/latest bid
      // while preserving all underlying bid and transaction data
      const lotMap = new Map();
      rawBids.forEach(b => {
        const matId = b.material?._id || b.material;
        if (!matId) return;

        const txn = txnMap.get(String(matId)) || b.transaction || null;

        if (!lotMap.has(matId)) {
          lotMap.set(matId, {
            ...b,
            transaction: txn,
            allMyBidsOnLot: [b],
          });
        } else {
          const existing = lotMap.get(matId);
          existing.allMyBidsOnLot.push(b);
          if (txn && !existing.transaction) {
            existing.transaction = txn;
          }
          // Keep the highest bid amount as the primary bid representation
          if (Number(b.amount) > Number(existing.amount)) {
            existing._id = b._id;
            existing.amount = b.amount;
            existing.status = b.status;
            existing.createdAt = b.createdAt;
          }
        }
      });

      const consolidated = Array.from(lotMap.values());
      setBids(consolidated);
      setLastUpdated(new Date());
    } catch (err) {
      console.error('Failed to fetch buyer bids:', err);
      toast.error('Could not load latest bids. Please check network connection.');
    } finally {
      setLoading(false);
      if (isManualRefresh) {
        setTimeout(() => setRefreshing(false), 500);
      }
    }
  }, []);

  useEffect(() => {
    fetchBids();
  }, [fetchBids]);

  // If navigated directly via `won` prop, sync activeTab
  useEffect(() => {
    if (won) setActiveTab('won');
  }, [won]);

  // ── Real-Time Socket.IO Synchronization ──
  useEffect(() => {
    const token = localStorage.getItem('sb_token');
    const socket = io(SOCKET_URL, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 6,
      auth: token ? { token } : {},
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      // Join user notifications room for real-time outbid pushes
      socket.emit('join:notifications');

      // Join auction rooms for all active materials in buyer's bids
      bidsRef.current.forEach(item => {
        const mat = item.material;
        if (mat?._id && mat.auction?.status === 'active') {
          socket.emit('join:auction', mat._id);
        }
      });
    });

    // Listen for new bids in real time
    socket.on('bid:new', (payload) => {
      if (!payload?.materialId) return;

      setBids(prevBids => {
        let wasOutbid = false;
        let materialName = '';

        const updated = prevBids.map(item => {
          if (String(item.material?._id) === String(payload.materialId)) {
            materialName = item.material.name || 'auction lot';
            const newHighest = Number(payload.currentHighestBid || payload.amount);
            const myBid = Number(item.amount);

            if (newHighest > myBid && item.status !== 'outbid') {
              wasOutbid = true;
            }

            return {
              ...item,
              material: {
                ...item.material,
                currentHighestBid: newHighest,
                bidsCount: payload.bidsCount || (item.material.bidsCount || 0) + 1,
              },
            };
          }
          return item;
        });

        if (wasOutbid) {
          toast((t) => (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <AlertTriangle size={20} color="#dc2626" />
              <div>
                <strong>Outbid Alert!</strong>
                <div style={{ fontSize: '0.8rem' }}>
                  A higher bid was placed on {materialName}.
                </div>
              </div>
            </div>
          ), { duration: 5000, id: `outbid-${payload.materialId}` });
        }

        return updated;
      });
    });

    // Listen for auction closed events
    socket.on('auction:closed', (payload) => {
      if (!payload?.materialId) return;

      setBids(prevBids => {
        return prevBids.map(item => {
          if (String(item.material?._id) === String(payload.materialId)) {
            const isMe = user?._id && String(payload.winner) === String(user._id);
            if (isMe) {
              toast.success(`🎉 Congratulations! You won the auction for ${item.material.name}!`);
            }
            return {
              ...item,
              material: {
                ...item.material,
                auction: {
                  ...item.material.auction,
                  status: 'closed',
                  winner: payload.winner,
                  winningBid: payload.winningBid,
                },
              },
            };
          }
          return item;
        });
      });
    });

    return () => {
      socket.disconnect();
    };
  }, [user?._id]);

  // ── Calculate 4 Summary Statistics (Actual Database Metrics) ──
  const stats = useMemo(() => {
    let winningCount = 0;
    let outbidCount = 0;
    let wonCount = 0;
    let totalBidsCount = 0;

    bids.forEach(b => {
      const mat = b.material || {};
      const auc = mat.auction || {};
      const myAmount = Number(b.amount) || 0;
      const topBid = Number(mat.currentHighestBid) || Number(mat.startingPrice) || myAmount;

      totalBidsCount += (b.allMyBidsOnLot?.length || 1);

      if (auc.status === 'closed') {
        const isWinner = (
          (auc.winner && String(auc.winner) === String(user?._id)) ||
          b.status === 'won'
        );
        if (isWinner) wonCount++;
      } else if (auc.status === 'active') {
        if (myAmount >= topBid) {
          winningCount++;
        } else {
          outbidCount++;
        }
      }
    });

    return {
      totalBids: totalBidsCount,
      uniqueAuctions: bids.length,
      winningCount,
      outbidCount,
      wonCount,
    };
  }, [bids, user?._id]);

  // ── Tab Counts Calculation (Real Backend Values) ──
  const tabCounts = useMemo(() => {
    const now = new Date().getTime();
    let winning = 0;
    let outbid = 0;
    let endingSoon = 0;
    let wonLots = 0;
    let lostLots = 0;

    bids.forEach(b => {
      const mat = b.material || {};
      const auc = mat.auction || {};
      const myAmount = Number(b.amount) || 0;
      const topBid = Number(mat.currentHighestBid) || Number(mat.startingPrice) || myAmount;
      const isClosed = auc.status === 'closed';

      if (isClosed) {
        const isWinner = (
          (auc.winner && String(auc.winner) === String(user?._id)) ||
          b.status === 'won'
        );
        if (isWinner) wonLots++;
        else lostLots++;
      } else {
        if (myAmount >= topBid) {
          winning++;
        } else {
          outbid++;
        }

        if (auc.endTime) {
          const diff = new Date(auc.endTime).getTime() - now;
          if (diff > 0 && diff <= 24 * 60 * 60 * 1000) {
            endingSoon++;
          }
        }
      }
    });

    return {
      all: bids.length,
      winning,
      outbid,
      endingSoon,
      won: wonLots,
      lost: lostLots,
    };
  }, [bids, user?._id]);

  // ── Unique Categories for Filter Dropdown ──
  const availableCategories = useMemo(() => {
    const set = new Set();
    bids.forEach(b => {
      if (b.material?.category) set.add(b.material.category);
    });
    return Array.from(set);
  }, [bids]);

  // ── Filter & Sort Bids ──
  const filteredBids = useMemo(() => {
    const now = new Date().getTime();

    return bids
      .filter(b => {
        const mat = b.material || {};
        const auc = mat.auction || {};
        const myAmount = Number(b.amount) || 0;
        const topBid = Number(mat.currentHighestBid) || Number(mat.startingPrice) || myAmount;
        const isClosed = auc.status === 'closed';
        const isWinner = isClosed && (
          (auc.winner && String(auc.winner) === String(user?._id)) ||
          b.status === 'won'
        );

        // 1. Tab Status Filter
        if (activeTab === 'winning' && (isClosed || myAmount < topBid)) return false;
        if (activeTab === 'outbid'  && (isClosed || myAmount >= topBid)) return false;
        if (activeTab === 'won'     && !isWinner) return false;
        if (activeTab === 'lost'    && (!isClosed || isWinner)) return false;
        if (activeTab === 'endingSoon') {
          if (isClosed || !auc.endTime) return false;
          const diff = new Date(auc.endTime).getTime() - now;
          if (diff <= 0 || diff > 24 * 60 * 60 * 1000) return false;
        }

        // 2. Category Filter
        if (categoryFilter !== 'all' && mat.category !== categoryFilter) return false;

        // 3. Search Query Filter
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const nameMatch = mat.name?.toLowerCase().includes(q);
          const catMatch = mat.category?.toLowerCase().includes(q);
          const locMatch = mat.location?.toLowerCase().includes(q);
          const idMatch = String(mat._id || '').toLowerCase().includes(q);
          if (!nameMatch && !catMatch && !locMatch && !idMatch) return false;
        }

        return true;
      })
      .sort((a, b) => {
        // Sort options
        if (sortBy === 'ending-soon') {
          const aEnd = a.material?.auction?.endTime ? new Date(a.material.auction.endTime).getTime() : Infinity;
          const bEnd = b.material?.auction?.endTime ? new Date(b.material.auction.endTime).getTime() : Infinity;
          return aEnd - bEnd;
        }
        if (sortBy === 'highest-bid') {
          return Number(b.amount) - Number(a.amount);
        }
        if (sortBy === 'highest-auction') {
          const aTop = Number(a.material?.currentHighestBid || a.amount);
          const bTop = Number(b.material?.currentHighestBid || b.amount);
          return bTop - aTop;
        }
        // Default: newest activity
        return new Date(b.createdAt || 0) - new Date(a.createdAt || 0);
      });
  }, [bids, activeTab, categoryFilter, searchQuery, sortBy, user?._id]);

  const handleOpenRebid = (material, currentAmount) => {
    setRebidMaterial(material);
    setRebidCurrentAmount(currentAmount);
  };

  const handleBidPlacedSuccess = () => {
    fetchBids();
  };

  if (loading) {
    return (
      <div className="buyer-bids-root">
        <div className="skeleton" style={{ height: 140, borderRadius: 16 }} />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16 }}>
          {[0, 1, 2, 3].map(i => (
            <div key={i} className="skeleton" style={{ height: 110, borderRadius: 16 }} />
          ))}
        </div>
        <div className="skeleton" style={{ height: 48, borderRadius: 12 }} />
        <div className="skeleton" style={{ height: 260, borderRadius: 16 }} />
      </div>
    );
  }

  const isFilterActive = searchQuery.trim() !== '' || categoryFilter !== 'all' || activeTab !== 'all';

  return (
    <div className="buyer-bids-root">
      {/* ── 1. Page Header Card ── */}
      <div className="bids-header-card">
        <div className="bids-header-top">
          <div className="bids-header-title-block">
            <h1>My Bids</h1>
            <p>Track your bidding activity, manage outbid notices, and monitor live auction countdowns.</p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="bids-header-status-badge">
              <span className="bids-pulse-dot" />
              <span>ScrapBid Live Stream</span>
            </div>
            <button
              type="button"
              className={`bids-refresh-btn ${refreshing ? 'spinning' : ''}`}
              onClick={() => fetchBids(true)}
              title="Refresh auction bids"
            >
              <RotateCw size={15} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Controls: Search, Category, Sort */}
        <div className="bids-controls-bar">
          <div className="bids-search-wrapper">
            <Search size={16} className="bids-search-icon" />
            <input
              type="text"
              className="bids-search-input"
              placeholder="Search by scrap material, category, yard location..."
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button
                type="button"
                className="bids-search-clear"
                onClick={() => setSearchQuery('')}
              >
                ×
              </button>
            )}
          </div>

          <div className="bids-filter-actions">
            {/* Category Dropdown */}
            {availableCategories.length > 0 && (
              <select
                className="bids-select-dropdown"
                value={categoryFilter}
                onChange={e => setCategoryFilter(e.target.value)}
              >
                <option value="all">All Categories</option>
                {availableCategories.map(cat => (
                  <option key={cat} value={cat}>{cat}</option>
                ))}
              </select>
            )}

            {/* Sort Dropdown */}
            <select
              className="bids-select-dropdown"
              value={sortBy}
              onChange={e => setSortBy(e.target.value)}
            >
              <option value="newest">Newest Activity</option>
              <option value="ending-soon">Ending Soonest</option>
              <option value="highest-bid">My Highest Bid</option>
              <option value="highest-auction">Highest Auction Price</option>
            </select>

            <span className="bids-updated-time">
              Last synced {lastUpdated.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
            </span>
          </div>
        </div>
      </div>

      {/* ── 2. Statistics Section (4 Responsive Real Summary Cards) ── */}
      <div className="bids-stats-grid">
        {/* Total Bids */}
        <div className="bids-stat-card">
          <div className="bids-stat-header">
            <div className="bids-stat-icon-wrap icon-wrap-blue">
              <Gavel size={20} />
            </div>
            <span className="bids-stat-pill pill-blue">{stats.uniqueAuctions} lots</span>
          </div>
          <div>
            <div className="bids-stat-value">{stats.totalBids}</div>
            <div className="bids-stat-label">Total Bids Placed</div>
            <div className="bids-stat-subtext">Across active & past auctions</div>
          </div>
        </div>

        {/* Currently Winning */}
        <div className="bids-stat-card">
          <div className="bids-stat-header">
            <div className="bids-stat-icon-wrap icon-wrap-green">
              <Trophy size={20} />
            </div>
            <span className="bids-stat-pill pill-green">Top Bidder</span>
          </div>
          <div>
            <div className="bids-stat-value" style={{ color: '#166534' }}>{stats.winningCount}</div>
            <div className="bids-stat-label">Currently Winning</div>
            <div className="bids-stat-subtext">You hold highest live bids</div>
          </div>
        </div>

        {/* Outbid */}
        <div className="bids-stat-card">
          <div className="bids-stat-header">
            <div className="bids-stat-icon-wrap icon-wrap-amber">
              <AlertTriangle size={20} />
            </div>
            <span className="bids-stat-pill pill-amber">Needs Action</span>
          </div>
          <div>
            <div className="bids-stat-value" style={{ color: stats.outbidCount > 0 ? '#dc2626' : 'inherit' }}>
              {stats.outbidCount}
            </div>
            <div className="bids-stat-label">Outbid Auctions</div>
            <div className="bids-stat-subtext">Place higher bid to regain lead</div>
          </div>
        </div>

        {/* Won Auctions */}
        <div className="bids-stat-card">
          <div className="bids-stat-header">
            <div className="bids-stat-icon-wrap icon-wrap-purple">
              <CheckCircle2 size={20} />
            </div>
            <span className="bids-stat-pill pill-gray">Completed</span>
          </div>
          <div>
            <div className="bids-stat-value">{stats.wonCount}</div>
            <div className="bids-stat-label">Won Auctions</div>
            <div className="bids-stat-subtext">Ready for settlement / pickup</div>
          </div>
        </div>
      </div>

      {/* ── 3. Bid Status Filter Tabs (6 Interactive Tabs) ── */}
      <div className="bids-tabs-container" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'all'}
          className={`bids-tab-btn ${activeTab === 'all' ? 'active' : ''}`}
          onClick={() => setActiveTab('all')}
        >
          <span>All Bids</span>
          <span className="bids-tab-count">{tabCounts.all}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'winning'}
          className={`bids-tab-btn ${activeTab === 'winning' ? 'active' : ''}`}
          onClick={() => setActiveTab('winning')}
        >
          <span>Winning</span>
          <span className="bids-tab-count">{tabCounts.winning}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'outbid'}
          className={`bids-tab-btn ${activeTab === 'outbid' ? 'active' : ''}`}
          onClick={() => setActiveTab('outbid')}
        >
          <span>Outbid</span>
          <span className="bids-tab-count">{tabCounts.outbid}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'endingSoon'}
          className={`bids-tab-btn ${activeTab === 'endingSoon' ? 'active' : ''}`}
          onClick={() => setActiveTab('endingSoon')}
        >
          <span>Ending Soon</span>
          <span className="bids-tab-count">{tabCounts.endingSoon}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'won'}
          className={`bids-tab-btn ${activeTab === 'won' ? 'active' : ''}`}
          onClick={() => setActiveTab('won')}
        >
          <span>Won</span>
          <span className="bids-tab-count">{tabCounts.won}</span>
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'lost'}
          className={`bids-tab-btn ${activeTab === 'lost' ? 'active' : ''}`}
          onClick={() => setActiveTab('lost')}
        >
          <span>Lost</span>
          <span className="bids-tab-count">{tabCounts.lost}</span>
        </button>
      </div>

      {/* ── 4. Premium Auction Bid Cards List / Empty State ── */}
      {filteredBids.length > 0 ? (
        <div className="bids-cards-list">
          {filteredBids.map(bidItem => (
            <AuctionBidCard
              key={bidItem._id}
              bidItem={bidItem}
              currentUserId={user?._id}
              onOpenRebid={handleOpenRebid}
            />
          ))}
        </div>
      ) : (
        <EmptyBidsState
          filterActive={isFilterActive}
          onResetFilter={() => {
            setActiveTab('all');
            setCategoryFilter('all');
            setSearchQuery('');
          }}
        />
      )}

      {/* ── 5. Instant Re-Bid Modal ── */}
      {rebidMaterial && (
        <PlaceBidModal
          material={rebidMaterial}
          myCurrentBid={rebidCurrentAmount}
          onClose={() => setRebidMaterial(null)}
          onBidSuccess={handleBidPlacedSuccess}
        />
      )}
    </div>
  );
}
