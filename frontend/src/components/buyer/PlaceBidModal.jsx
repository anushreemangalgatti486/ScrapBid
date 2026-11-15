import React, { useState } from 'react';
import { X, Gavel, TrendingUp, AlertCircle, CheckCircle2 } from 'lucide-react';
import { bidsAPI } from '../../services/api';
import toast from 'react-hot-toast';

export default function PlaceBidModal({ material, myCurrentBid, onClose, onBidSuccess }) {
  if (!material) return null;

  const currentHighest = Number(material.currentHighestBid) || Number(material.startingPrice) || 0;
  const increment = Number(material.minBidIncrement) || 100;
  const minimumBid = currentHighest + increment;

  const [amount, setAmount] = useState(minimumBid);
  const [submitting, setSubmitting] = useState(false);

  const quantity = Number(material.quantity) || 1;
  const totalEstimatedCost = amount * quantity;

  const handleIncrement = (inc) => {
    setAmount(prev => Math.max(minimumBid, prev + inc));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (amount < minimumBid) {
      toast.error(`Minimum acceptable bid is ₹${minimumBid.toLocaleString()}`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await bidsAPI.place(material._id, amount);
      toast.success(`Success! Bid of ₹${amount.toLocaleString()}/${material.unit || 'unit'} placed.`);
      if (onBidSuccess) {
        onBidSuccess({
          materialId: material._id,
          newBidAmount: amount,
          bid: res.data?.bid,
        });
      }
      onClose();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to place bid. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bid-modal-overlay" onClick={onClose}>
      <div className="bid-modal-card" onClick={e => e.stopPropagation()}>
        <div className="bid-modal-header">
          <div>
            <div style={{ fontSize: '0.78rem', color: 'var(--sb-primary)', fontWeight: 700, textTransform: 'uppercase' }}>
              Instant Auction Re-Bid
            </div>
            <h3>{material.name}</h3>
          </div>
          <button type="button" className="bid-modal-close-btn" onClick={onClose} aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="bid-modal-body">
          <div className="bid-modal-lot-summary">
            <div>
              <div style={{ fontSize: '0.74rem', color: 'var(--sb-text-muted)' }}>Current Top Bid</div>
              <div style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--sb-text-main)' }}>
                ₹{currentHighest.toLocaleString()}/{material.unit || 'unit'}
              </div>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: '0.74rem', color: 'var(--sb-text-muted)' }}>Lot Quantity</div>
              <div style={{ fontSize: '1rem', fontWeight: 700, color: 'var(--sb-text-main)' }}>
                {material.quantity} {material.unit}
              </div>
            </div>
          </div>

          <div className="bid-modal-amount-input-group">
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.82rem', fontWeight: 600 }}>
              <span>Your New Bid Amount</span>
              <span style={{ color: 'var(--sb-text-muted)' }}>
                Min: ₹{minimumBid.toLocaleString()}/{material.unit || 'unit'}
              </span>
            </div>

            <div className="bid-modal-input-wrap">
              <span className="bid-modal-currency-prefix">₹</span>
              <input
                type="number"
                className="bid-modal-input"
                min={minimumBid}
                step={increment}
                value={amount}
                onChange={e => setAmount(Number(e.target.value))}
                autoFocus
                required
              />
              <span className="bid-modal-unit-tag">/{material.unit || 'unit'}</span>
            </div>

            <div className="bid-quick-increments">
              <button type="button" className="quick-inc-btn" onClick={() => handleIncrement(increment)}>
                +{increment >= 1000 ? `₹${increment/1000}k` : `₹${increment}`} (Min)
              </button>
              <button type="button" className="quick-inc-btn" onClick={() => handleIncrement(500)}>
                +₹500
              </button>
              <button type="button" className="quick-inc-btn" onClick={() => handleIncrement(1000)}>
                +₹1,000
              </button>
              <button type="button" className="quick-inc-btn" onClick={() => handleIncrement(5000)}>
                +₹5,000
              </button>
            </div>
          </div>

          <div className="bid-modal-calc-box">
            <span>Estimated Lot Total ({quantity} {material.unit}):</span>
            <span className="bid-modal-calc-val">₹{totalEstimatedCost.toLocaleString()}</span>
          </div>

          <button
            type="submit"
            className="bid-modal-submit-btn"
            disabled={submitting || amount < minimumBid}
          >
            {submitting ? (
              <span>Submitting Bid to Engine...</span>
            ) : (
              <>
                <Gavel size={18} />
                <span>Confirm Bid of ₹{amount.toLocaleString()}/{material.unit || 'unit'}</span>
              </>
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
