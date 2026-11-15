import React from 'react';
import { Link } from 'react-router-dom';
import { Gavel, Search, ArrowRight, Zap, Trophy, ShieldCheck } from 'lucide-react';

export default function EmptyBidsState({ filterActive = false, onResetFilter }) {
  if (filterActive) {
    return (
      <div className="bids-empty-state">
        <div className="bids-empty-illustration-wrap">
          <Search size={44} />
        </div>
        <h3 className="bids-empty-title">No bids match your search or filter</h3>
        <p className="bids-empty-desc">
          Try clearing your search terms or switching to another category tab to view your active bidding records.
        </p>
        <div className="bids-empty-btn-group">
          <button
            type="button"
            className="btn-scrapbid-primary"
            onClick={onResetFilter}
          >
            Reset Filters
          </button>
          <Link to="/buyer/auctions" className="btn-scrapbid-secondary">
            View Live Auctions <ArrowRight size={14} />
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="bids-empty-state">
      <div className="bids-empty-illustration-wrap">
        <Gavel size={48} strokeWidth={1.8} />
      </div>

      <h2 className="bids-empty-title">Your bidding journey starts here.</h2>
      <p className="bids-empty-desc">
        Explore active scrap auctions, compare materials and place your first bid.
      </p>

      <div className="bids-empty-btn-group">
        <Link to="/buyer/auctions" className="btn-scrapbid-primary">
          <Zap size={16} />
          <span>Explore Live Auctions</span>
          <ArrowRight size={16} />
        </Link>
        <Link to="/buyer/explore" className="btn-scrapbid-secondary">
          <Search size={15} />
          <span>Browse Materials</span>
        </Link>
      </div>
    </div>
  );
}
