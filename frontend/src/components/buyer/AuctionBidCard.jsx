import React, { useState, useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Gavel,
  Trophy,
  AlertTriangle,
  Clock,
  MapPin,
  Scale,
  TrendingUp,
  History,
  CreditCard,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  CheckCircle2,
  Package,
  ArrowRight,
} from 'lucide-react';
import BidHistoryTimeline from './BidHistoryTimeline';
import { getImageUrl } from '../../utils/imageUrl';
import { getReconciled } from '../../utils/reconciledTransaction';

export default function AuctionBidCard({
  bidItem,
  onOpenRebid,
  currentUserId,
}) {
  const navigate = useNavigate();
  const [showTimeline, setShowTimeline] = useState(false);
  const [imgError, setImgError] = useState(false);

  const material = bidItem.material || {};
  const auction = material.auction || {};

  const myBidAmount = Number(bidItem.amount) || 0;
  const currentHighestBid = Number(material.currentHighestBid) || Number(material.startingPrice) || myBidAmount;

  // Derive status:
  // Is this auction active or closed?
  const isAuctionActive = auction.status === 'active';
  const isAuctionClosed = auction.status === 'closed';

  // Did the buyer win?
  const isWinner = isAuctionClosed && (
    (auction.winner && String(auction.winner) === String(currentUserId)) ||
    (auction.winningBid && String(auction.winningBid) === String(bidItem._id)) ||
    bidItem.status === 'won'
  );

  // Transaction lifecycle status (from single backend reconciled source of truth)
  const transaction = bidItem.transaction;
  const r = getReconciled(transaction);
  const advancePct = r?.advancePercentage ?? 10;
  const isDealCompleted = Boolean(r?.isCompleted);
  const isWeightSubmitted = Boolean(r?.isWeightSubmitted);
  const isWeightConfirmed = Boolean(r?.isWeightConfirmed);
  const isPaymentProcessing = Boolean(r?.isAdvanceSubmittedAwaitingSeller || r?.isBalanceSubmittedAwaitingSeller);
  const isAdvancePending = isWinner && Boolean(r ? (!r.isAdvancePaidVerified && !r.isCompleted && !isPaymentProcessing && ['ORDER_PLACED', 'ACCEPTED', 'PAYMENT_FAILED'].includes(r.unifiedStatus)) : true);
  const isBalancePending = isWinner && Boolean(r && r.isAdvancePaidVerified && isWeightConfirmed && !r.isBalancePaidVerified && !r.isCompleted && !isPaymentProcessing);
  const isDealInProgress = !isDealCompleted && (isAdvancePending || isBalancePending || isWeightSubmitted || isPaymentProcessing || ['PICKUP_SCHEDULED', 'COLLECTED', 'ACCEPTED'].includes(r?.unifiedStatus));

  // Are they currently winning (highest bidder during active auction)?
  const isCurrentlyWinning = isAuctionActive && myBidAmount >= currentHighestBid;

  // Have they been outbid?
  const isOutbid = isAuctionActive && myBidAmount < currentHighestBid;

  // Did they lose?
  const isLost = isAuctionClosed && !isWinner;

  // Compute bid gap if outbid
  const bidGap = Math.max(0, currentHighestBid - myBidAmount);

  // ── Countdown Timer Logic ──
  const [timeLeftStr, setTimeLeftStr] = useState('');
  const [isUrgent, setIsUrgent] = useState(false);

  useEffect(() => {
    if (!auction.endTime || isAuctionClosed) {
      setTimeLeftStr('Auction Closed');
      return;
    }

    const calcTime = () => {
      const now = new Date().getTime();
      const end = new Date(auction.endTime).getTime();
      const diff = end - now;

      if (diff <= 0) {
        setTimeLeftStr('Auction Ended');
        setIsUrgent(false);
        return;
      }

      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
      const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
      const seconds = Math.floor((diff % (1000 * 60)) / 1000);

      // Urgent if less than 2 hours
      setIsUrgent(diff < 2 * 60 * 60 * 1000);

      if (days > 0) {
        setTimeLeftStr(`${days}d ${hours}h ${minutes}m ${seconds}s`);
      } else {
        setTimeLeftStr(`${String(hours).padStart(2, '0')}h : ${String(minutes).padStart(2, '0')}m : ${String(seconds).padStart(2, '0')}s`);
      }
    };

    calcTime();
    const interval = setInterval(calcTime, 1000);
    return () => clearInterval(interval);
  }, [auction.endTime, isAuctionClosed]);

  // Card status class
  const cardStatusClass = isCurrentlyWinning
    ? 'card-winning'
    : isOutbid
    ? 'card-outbid'
    : isWinner
    ? 'card-won'
    : 'card-lost';

  const sellerName = material.seller?.businessName || material.seller?.name || 'Verified Scrap Yard';
  const sellerCity = material.seller?.city || material.location || 'India';

  return (
    <div className={`auction-bid-card ${cardStatusClass}`}>
      <div className="bid-card-main-content">
        {/* 1. Thumbnail Image */}
        <div className="bid-card-img-wrap">
          {!imgError && material.images && material.images[0] ? (
            <img
              src={getImageUrl(material.images[0])}
              alt={material.name || 'Scrap Material'}
              className="bid-card-img"
              loading="lazy"
              onError={() => setImgError(true)}
            />
          ) : (
            <div className="bid-card-img-fallback">
              <Package size={28} />
              <span>{material.category || 'Scrap'}</span>
            </div>
          )}
        </div>

        {/* 2. Material Info Column */}
        <div className="bid-card-info-col">
          <div className="bid-card-tag-row">
            <span className="bid-category-pill">{material.category || 'Industrial Scrap'}</span>
            {material.materialType && (
              <span className="bid-category-pill" style={{ opacity: 0.85 }}>{material.materialType}</span>
            )}
          </div>

          <h3 className="bid-card-title">
            <Link to={`/materials/${material._id || ''}`}>
              {material.name || 'Scrap Material Lot'}
            </Link>
          </h3>

          <div className="bid-card-meta-row">
            <div className="bid-meta-item">
              <Scale size={14} color="var(--sb-primary)" />
              <span><strong>{material.quantity || 1}</strong> {material.unit || 'tonnes'}</span>
            </div>
            <div className="bid-meta-item">
              <MapPin size={14} color="var(--sb-text-muted)" />
              <span>{material.location || sellerCity}</span>
            </div>
            <div className="bid-meta-item">
              <ShieldCheck size={14} color="#166534" />
              <span>{sellerName}</span>
            </div>
          </div>
        </div>

        {/* 3. Pricing & Bidding Details Column */}
        <div className="bid-card-pricing-col">
          {/* Status Badge */}
          <div>
            {isCurrentlyWinning && (
              <span className="bid-status-pill status-badge-winning">
                <Trophy size={13} />
                <span>Currently Winning (Top Bidder)</span>
              </span>
            )}
            {isOutbid && (
              <span className="bid-status-pill status-badge-outbid">
                <AlertTriangle size={13} />
                <span>Outbid by ₹{bidGap.toLocaleString()}/{material.unit || 'unit'}</span>
              </span>
            )}
            {isWinner && (
              <span
                className="bid-status-pill status-badge-won"
                style={
                  isDealCompleted
                    ? { background: '#dcfce7', color: '#15803d', border: '1px solid #86efac' }
                    : isAdvancePending
                    ? { background: '#dbeafe', color: '#1e40af', border: '1px solid #93c5fd' }
                    : isBalancePending
                    ? { background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a' }
                    : isWeightSubmitted
                    ? { background: '#f3e8ff', color: '#7e22ce', border: '1px solid #d8b4fe' }
                    : isPaymentProcessing
                    ? { background: '#fef3c7', color: '#b45309', border: '1px solid #fde68a' }
                    : isDealInProgress
                    ? { background: '#e0f2fe', color: '#0369a1', border: '1px solid #7dd3fc' }
                    : {}
                }
              >
                <CheckCircle2 size={13} />
                <span>
                  {isDealCompleted
                    ? 'Auction Won · Deal Settled & Completed'
                    : isAdvancePending
                    ? `Auction Won · ${advancePct}% Advance Due`
                    : isBalancePending
                    ? 'Weight Confirmed · Pay Remaining Balance'
                    : isWeightSubmitted
                    ? 'Auction Won · Weight Verification Required'
                    : isPaymentProcessing
                    ? 'Auction Won · Payment Under Verification'
                    : `${advancePct}% Advance Paid · Ready for Pickup`}
                </span>
              </span>
            )}
            {isLost && (
              <span className="bid-status-pill status-badge-lost">
                <Clock size={13} />
                <span>Auction Ended (Outbid)</span>
              </span>
            )}
          </div>

          <div className="pricing-row-split">
            <div>
              <div className="pricing-label">My Latest Bid</div>
              <div className="pricing-val-my">
                ₹{myBidAmount.toLocaleString()} <span style={{ fontSize: '0.74rem', fontWeight: 500 }}>/{material.unit || 'unit'}</span>
              </div>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div className="pricing-label">
                {isAuctionClosed ? 'Winning Final Bid' : 'Current Top Bid'}
              </div>
              <div
                className="pricing-val-high"
                style={{ color: isCurrentlyWinning ? '#166534' : isOutbid ? 'var(--sb-accent-coral)' : 'inherit' }}
              >
                ₹{currentHighestBid.toLocaleString()}
              </div>
            </div>
          </div>

          {/* Time Remaining Countdown / Ended Notice */}
          <div className="countdown-box">
            <Clock size={14} color={isUrgent ? 'var(--sb-accent-coral)' : 'var(--sb-primary)'} />
            <span>Time Left:</span>
            <span className={`countdown-digits ${isUrgent ? 'countdown-urgent' : ''}`}>
              {timeLeftStr}
            </span>
          </div>
        </div>

        {/* 4. Action Buttons Column */}
        <div className="bid-card-actions-col">
          {isOutbid && (
            <button
              type="button"
              className="btn-scrapbid-primary"
              onClick={() => onOpenRebid(material, myBidAmount)}
              title="Place a higher bid to regain the lead"
            >
              <TrendingUp size={16} />
              <span>Place Higher Bid</span>
            </button>
          )}

          {isCurrentlyWinning && (
            <Link
              to={`/materials/${material._id}`}
              className="btn-scrapbid-primary"
              style={{ background: '#166534' }}
              title="You are currently in the lead. Watch live auction."
            >
              <ExternalLink size={15} />
              <span>View Live Auction</span>
            </Link>
          )}

          {isWinner && isDealCompleted && (
            <Link
              to="/buyer/transactions"
              className="btn-scrapbid-primary"
              style={{
                background: '#15803d',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                boxShadow: '0 2px 8px rgba(21, 128, 61, 0.25)',
              }}
              title="Payment & settlement completed. View official receipt & invoice."
            >
              <CheckCircle2 size={16} />
              <span>Completed (View Receipt)</span>
              <ArrowRight size={14} />
            </Link>
          )}

          {isWinner && isAdvancePending && (
            <Link
              to="/buyer/transactions"
              className="btn-scrapbid-primary"
              style={{
                background: '#1e40af',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                boxShadow: '0 2px 8px rgba(30, 64, 175, 0.25)',
              }}
              title={`Pay ${advancePct}% advance deposit to authorize scrap collection.`}
            >
              <CreditCard size={16} />
              <span>Pay {advancePct}% Advance →</span>
              <ArrowRight size={14} />
            </Link>
          )}

          {isWinner && isBalancePending && (
            <Link
              to="/buyer/transactions"
              className="btn-scrapbid-primary"
              style={{
                background: '#166534',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                boxShadow: '0 2px 8px rgba(22, 101, 52, 0.25)',
              }}
              title="Weight verified. Settle remaining balance."
            >
              <CreditCard size={16} />
              <span>Pay Remaining Balance →</span>
              <ArrowRight size={14} />
            </Link>
          )}

          {isWinner && isWeightSubmitted && (
            <Link
              to="/buyer/transactions"
              className="btn-scrapbid-primary"
              style={{
                background: '#2563eb',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
              title="Seller has submitted net measured weight. Please verify."
            >
              <Scale size={16} />
              <span>Verify Scale Weight</span>
              <ArrowRight size={14} />
            </Link>
          )}

          {isWinner && isPaymentProcessing && (
            <Link
              to="/buyer/transactions"
              className="btn-scrapbid-primary"
              style={{
                background: '#d97706',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
              title="Payment is under verification by seller."
            >
              <Clock size={16} />
              <span>Payment Verifying...</span>
              <ArrowRight size={14} />
            </Link>
          )}

          {isWinner && !isDealCompleted && !isAdvancePending && !isBalancePending && !isWeightSubmitted && !isPaymentProcessing && (
            <Link
              to="/buyer/transactions"
              className="btn-scrapbid-primary"
              style={{
                background: '#166534',
                color: '#fff',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
              }}
              title="View order details and scrap collection schedule"
            >
              <Package size={16} />
              <span>View Order Details</span>
              <ArrowRight size={14} />
            </Link>
          )}

          {isLost && (
            <Link
              to="/buyer/explore"
              className="btn-scrapbid-secondary"
            >
              <span>Explore Materials</span>
            </Link>
          )}

          <button
            type="button"
            className="btn-scrapbid-secondary"
            onClick={() => setShowTimeline(prev => !prev)}
            aria-expanded={showTimeline}
          >
            <History size={14} />
            <span>{showTimeline ? 'Hide History' : 'Bid History'}</span>
            {showTimeline ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {/* 5. Expandable Vertical Bid History Timeline */}
      {showTimeline && (
        <div className="bid-history-drawer">
          <div className="timeline-header">
            <h4>
              <History size={15} color="var(--sb-primary)" />
              <span>Bidding Audit Trail & Increments</span>
            </h4>
            <span style={{ fontSize: '0.76rem', color: 'var(--sb-text-subtle)' }}>
              Total bids: {material.bidsCount || 1}
            </span>
          </div>

          <BidHistoryTimeline
            materialId={material._id}
            myBidAmount={myBidAmount}
            auctionStatus={auction.status}
            winningBidId={auction.winningBid}
          />
        </div>
      )}
    </div>
  );
}
