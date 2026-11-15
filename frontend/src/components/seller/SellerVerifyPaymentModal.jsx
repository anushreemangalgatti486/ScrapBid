import React, { useState } from 'react'
import {
  CheckCircle2,
  AlertTriangle,
  X,
  Banknote,
  Smartphone,
  Copy,
  Check,
  ExternalLink,
  ShieldCheck,
  Loader2
} from 'lucide-react'
import { paymentAPI } from '../../services/api'
import { getReconciled } from '../../utils/reconciledTransaction'
import toast from 'react-hot-toast'
import { format } from 'date-fns'

export default function SellerVerifyPaymentModal({ isOpen, onClose, tx, onVerificationSuccess }) {
  if (!isOpen || !tx) return null

  const [acting, setActing] = useState(false)
  const [showDisputeInput, setShowDisputeInput] = useState(false)
  const [disputeReason, setDisputeReason] = useState('')
  const [copied, setCopied] = useState(false)

  const offline = tx.offlinePayment || {}
  const method = offline.method || tx.sellerPaymentPreference?.preferredMethod || 'offline'
  const isUpi = method === 'upi'

  const r = getReconciled(tx)
  const remainingBalance = r.buyerOutstandingBalance

  const handleCopyUtr = () => {
    if (!offline.transactionReference) return
    navigator.clipboard.writeText(offline.transactionReference)
    setCopied(true)
    toast.success('UTR copied to clipboard')
    setTimeout(() => setCopied(false), 2000)
  }

  const handleVerify = async () => {
    setActing(true)
    try {
      await paymentAPI.verifyOffline(tx._id)
      toast.success('Offline payment verified successfully! Transaction is now completed.')
      onVerificationSuccess?.()
      onClose()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to verify payment')
    } finally {
      setActing(false)
    }
  }

  const handleDispute = async (e) => {
    e?.preventDefault()
    if (!disputeReason.trim()) {
      toast.error('Please specify why this payment could not be verified')
      return
    }

    setActing(true)
    try {
      await paymentAPI.disputeOffline(tx._id, { reason: disputeReason.trim() })
      toast.success('Payment dispute raised. Buyer and admin have been notified.')
      onVerificationSuccess?.()
      onClose()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to raise dispute')
    } finally {
      setActing(false)
    }
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(15, 23, 42, 0.75)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        overflowY: 'auto',
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: '#ffffff',
          borderRadius: 20,
          maxWidth: 540,
          width: '100%',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          maxHeight: '90vh',
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div style={{
          padding: '18px 24px',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          background: '#f8fafc',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 40, height: 40, borderRadius: 10, background: isUpi ? '#eff6ff' : '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center', color: isUpi ? '#2563eb' : '#166534' }}>
              {isUpi ? <Smartphone size={22} /> : <Banknote size={22} />}
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#0f172a' }}>
                Verify Buyer Offline Payment
              </h3>
              <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                Lot: {tx.material?.name || 'Scrap Lot'} • #{String(tx._id).slice(-8).toUpperCase()}
              </div>
            </div>
          </div>

          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer' }}>
            <X size={22} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '20px 24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Amount Box */}
          <div style={{
            background: '#f0fdf4',
            border: '1.5px solid #86efac',
            borderRadius: 12,
            padding: 16,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}>
            <div>
              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#166534', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Offline Amount to Verify
              </span>
              <div style={{ fontSize: '1.6rem', fontWeight: 900, color: '#166534', margin: '4px 0 0' }}>
                ₹{remainingBalance.toLocaleString('en-IN')}
              </div>
            </div>

            <div style={{ textAlign: 'right' }}>
              <span style={{ fontSize: '0.7rem', color: '#64748b', display: 'block' }}>Payment Method</span>
              <span style={{
                fontSize: '0.8rem',
                fontWeight: 700,
                background: '#dcfce7',
                color: '#15803d',
                padding: '4px 10px',
                borderRadius: 8,
                display: 'inline-block',
                marginTop: 2,
              }}>
                {method.toUpperCase()}
              </span>
            </div>
          </div>

          {/* Submission Details */}
          <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div>
              <span style={{ fontSize: '0.72rem', color: '#64748b', display: 'block' }}>Buyer</span>
              <strong style={{ fontSize: '0.9rem', color: '#0f172a' }}>
                {tx.buyer?.businessName || tx.buyer?.name || 'Buyer'}
              </strong>
            </div>

            {isUpi && offline.transactionReference && (
              <div>
                <span style={{ fontSize: '0.72rem', color: '#64748b', display: 'block' }}>UPI Reference / UTR Number</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 4 }}>
                  <code style={{ fontSize: '1rem', fontWeight: 700, background: '#ffffff', padding: '6px 12px', borderRadius: 8, border: '1px solid #cbd5e1', color: '#1e293b' }}>
                    {offline.transactionReference}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyUtr}
                    style={{
                      padding: '6px 12px',
                      background: copied ? '#dcfce7' : '#e2e8f0',
                      color: copied ? '#166534' : '#334155',
                      border: 'none',
                      borderRadius: 8,
                      fontSize: '0.75rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <span style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 4, display: 'block' }}>
                  Please check your bank app / SMS to verify that this reference matches your credited funds.
                </span>
              </div>
            )}

            {offline.paidAt && (
              <div>
                <span style={{ fontSize: '0.72rem', color: '#64748b', display: 'block' }}>Marked as Paid At</span>
                <span style={{ fontSize: '0.85rem', color: '#334155', fontWeight: 500 }}>
                  {format(new Date(offline.paidAt), 'dd MMMM yyyy, hh:mm a')}
                </span>
              </div>
            )}

            {offline.notes && (
              <div>
                <span style={{ fontSize: '0.72rem', color: '#64748b', display: 'block' }}>Buyer Notes</span>
                <span style={{ fontSize: '0.85rem', color: '#334155', fontStyle: 'italic' }}>
                  "{offline.notes}"
                </span>
              </div>
            )}

            {offline.evidenceUrl && (
              <div style={{ marginTop: 4 }}>
                <a
                  href={offline.evidenceUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    fontSize: '0.8rem',
                    color: '#2563eb',
                    fontWeight: 600,
                    textDecoration: 'none',
                  }}
                >
                  <ExternalLink size={14} /> View Buyer Payment Receipt / Screenshot
                </a>
              </div>
            )}
          </div>

          {/* Dispute Input Section (Toggled) */}
          {showDisputeInput ? (
            <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 12, padding: 14 }}>
              <label style={{ fontSize: '0.8rem', fontWeight: 700, color: '#991b1b', display: 'block', marginBottom: 6 }}>
                Reason for Payment Dispute *
              </label>
              <textarea
                className="form-input"
                rows={3}
                placeholder="e.g. UTR number not credited to bank account, or incorrect cash amount handed over"
                value={disputeReason}
                onChange={e => setDisputeReason(e.target.value)}
                style={{ fontSize: '0.825rem', width: '100%' }}
              />
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 10 }}>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setShowDisputeInput(false)}
                  disabled={acting}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  onClick={handleDispute}
                  disabled={acting}
                  style={{ fontWeight: 700 }}
                >
                  {acting ? <Loader2 size={14} className="sb-spin" /> : <AlertTriangle size={14} />} Confirm Dispute
                </button>
              </div>
            </div>
          ) : null}

          {/* Action Buttons */}
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, borderTop: '1px solid #e2e8f0' }}>
            {!showDisputeInput && (
              <button
                type="button"
                className="btn btn-ghost"
                style={{ color: '#dc2626', fontSize: '0.825rem' }}
                onClick={() => setShowDisputeInput(true)}
                disabled={acting}
              >
                <AlertTriangle size={14} /> Payment Not Received?
              </button>
            )}

            <div style={{ display: 'flex', gap: 10, marginLeft: 'auto' }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={onClose}
                disabled={acting}
              >
                Close
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={acting}
                onClick={handleVerify}
                style={{
                  background: '#166534',
                  borderColor: '#166534',
                  fontWeight: 700,
                  padding: '10px 22px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                {acting ? (
                  <>
                    <Loader2 size={16} className="sb-spin" /> Verifying...
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={16} /> Confirm Receipt & Finalize Deal
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
