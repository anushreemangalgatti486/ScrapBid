import React, { useEffect, useState } from 'react';
import { Clock, ShieldCheck, CheckCircle2, AlertTriangle, Trophy, History } from 'lucide-react';
import { bidsAPI } from '../../services/api';
import { format } from 'date-fns';

export default function BidHistoryTimeline({ materialId, myBidAmount, auctionStatus, winningBidId }) {
  const [bids, setBids] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!materialId) return;
    let isMounted = true;
    bidsAPI.getForMaterial(materialId)
      .then(res => {
        if (!isMounted) return;
        const allBids = res.data?.bids || [];
        // Sort chronologically ascending for vertical timeline
        setBids(allBids.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt)));
      })
      .catch(() => {
        if (isMounted) setBids([]);
      })
      .finally(() => {
        if (isMounted) setLoading(false);
      });

    return () => { isMounted = false; };
  }, [materialId]);

  if (loading) {
    return (
      <div style={{ padding: '16px 0', display: 'flex', flexDirection: 'column', gap: 10 }}>
        <div className="skeleton" style={{ height: 18, width: 140 }} />
        <div className="skeleton" style={{ height: 14, width: '80%' }} />
        <div className="skeleton" style={{ height: 14, width: '60%' }} />
      </div>
    );
  }

  if (bids.length === 0) {
    return (
      <div style={{ fontSize: '0.84rem', color: 'var(--sb-text-muted)', padding: '10px 0' }}>
        No historical bid trail available for this lot.
      </div>
    );
  }

  const highestBidAmount = Math.max(...bids.map(b => b.amount || 0));

  return (
    <div className="vertical-timeline">
      {bids.map((b, idx) => {
        const isMyBid = Number(b.amount) === Number(myBidAmount);
        const isTop = Number(b.amount) === highestBidAmount;
        const isWon = auctionStatus === 'closed' && (b._id === winningBidId || isTop);

        let statusText = 'Outbid';
        if (isWon) statusText = 'Winning Bid (Winner)';
        else if (isTop && auctionStatus === 'active') statusText = 'Current Top Bid';
        else if (isMyBid) statusText = 'Your Bid';

        return (
          <div
            key={b._id || idx}
            className={`timeline-entry ${isMyBid ? 'is-my-bid' : ''} ${isTop ? 'is-winning' : ''}`}
          >
            <div className="timeline-dot" />
            <div className="timeline-content">
              <div className="timeline-action-label">
                {isMyBid ? (
                  <span style={{ color: 'var(--sb-primary)' }}>Your Bid Placed</span>
                ) : (
                  <span>{b.anonymousLabel || `Trader #${idx + 1}`} Bid</span>
                )}
                {isTop && (
                  <span
                    style={{
                      marginLeft: 8,
                      fontSize: '0.7rem',
                      background: isWon ? '#166534' : '#dcfce7',
                      color: isWon ? '#fff' : '#15803d',
                      padding: '1px 6px',
                      borderRadius: 4,
                      fontWeight: 700,
                    }}
                  >
                    {isWon ? 'Won Auction' : 'Highest'}
                  </span>
                )}
              </div>
              <div className="timeline-time">
                {b.createdAt ? format(new Date(b.createdAt), 'dd MMM yyyy, hh:mm a') : '—'} • {statusText}
              </div>
            </div>

            <div className="timeline-amount">
              ₹{Number(b.amount).toLocaleString()}
            </div>
          </div>
        );
      })}

      {auctionStatus === 'closed' && (
        <div className="timeline-entry is-winning" style={{ marginTop: 6 }}>
          <div className="timeline-dot" style={{ background: '#166534', borderColor: '#166534' }} />
          <div className="timeline-content">
            <div className="timeline-action-label" style={{ color: '#166534' }}>
              Auction Closed & Result Settled
            </div>
            <div className="timeline-time">
              Final winning bid verified by ScrapBid smart auction engine.
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
