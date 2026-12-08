import React, { useState, useRef, useEffect } from 'react'
import {
  Banknote,
  Smartphone,
  QrCode,
  Copy,
  Check,
  Upload,
  X,
  AlertCircle,
  Loader2,
  ShieldCheck,
  Building,
  CreditCard
} from 'lucide-react'
import { paymentAPI } from '../../services/api'
import { getReconciled } from '../../utils/reconciledTransaction'
import { getImageUrl } from '../../utils/imageUrl'
import { validateUtrReference } from '../../utils/validation'
import toast from 'react-hot-toast'

export default function BuyerOfflinePaymentModal({ isOpen, onClose, tx, onPaymentSuccess }) {
  const sellerInfo = tx?.sellerPaymentInfo || tx?.sellerPaymentPreference || {}
  const sellerPref = sellerInfo.preferredMethod || 'either'
  const defaultMethod = sellerPref === 'cash' ? 'cash' : (sellerPref === 'upi' ? 'upi' : 'upi')

  const [method, setMethod] = useState(defaultMethod)
  const [transactionRef, setTransactionRef] = useState('')
  const [notes, setNotes] = useState('')
  const [copied, setCopied] = useState(false)
  const [file, setFile] = useState(null)
  const [filePreview, setFilePreview] = useState(null)
  const [qrImgError, setQrImgError] = useState(false)
  const [utrError, setUtrError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const fileInputRef = useRef(null)

  const rawQrUrl = sellerInfo.upiQrCodeUrl || ''

  useEffect(() => {
    setQrImgError(false)
    setUtrError('')
  }, [tx?._id, rawQrUrl])

  if (!isOpen || !tx) return null

  const r = getReconciled(tx)
  const remainingBalance = r.buyerOutstandingBalance

  const upiId = sellerInfo.upiId || ''
  const upiQrCodeUrl = !qrImgError && rawQrUrl ? getImageUrl(rawQrUrl) : ''
  const payeeName = sellerInfo.accountHolderName || sellerInfo.businessName || tx.seller?.businessName || tx.seller?.name || 'Seller'

  const handleCopyUpi = () => {
    if (!upiId) return
    navigator.clipboard.writeText(upiId)
    setCopied(true)
    toast.success('UPI ID copied to clipboard')
    setTimeout(() => setCopied(false), 2000)
  }

  const handleFileChange = (e) => {
    const selected = e.target.files?.[0]
    if (!selected) return

    if (!selected.type.startsWith('image/') && selected.type !== 'application/pdf') {
      toast.error('Only image or PDF receipts are allowed')
      return
    }

    if (selected.size > 10 * 1024 * 1024) {
      toast.error('File size must be under 10MB')
      return
    }

    setFile(selected)
    if (selected.type.startsWith('image/')) {
      const reader = new FileReader()
      reader.onload = () => setFilePreview(reader.result)
      reader.readAsDataURL(selected)
    } else {
      setFilePreview(null)
    }
  }

  const handleSubmit = async (e) => {
    e?.preventDefault()

    if (method === 'upi') {
      const err = validateUtrReference(transactionRef, { required: true })
      if (err) {
        setUtrError(err)
        toast.error(err)
        return
      }
    }
    setUtrError('')

    setSubmitting(true)
    try {
      const formData = new FormData()
      formData.append('method', method)
      if (method === 'upi') {
        formData.append('transactionReference', transactionRef.trim())
      }
      if (notes.trim()) {
        formData.append('notes', notes.trim())
      }
      if (file) {
        formData.append('evidence', file)
      }

      await paymentAPI.offlinePay(tx._id, formData)
      toast.success(
        method === 'upi'
          ? `UPI payment reference submitted! Seller notified to verify receipt.`
          : `Cash payment marked as completed! Seller notified to confirm receipt.`
      )
      onPaymentSuccess?.()
      onClose()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit offline payment')
    } finally {
      setSubmitting(false)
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
          maxWidth: 580,
          width: '100%',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          maxHeight: '92vh',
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
          background: 'linear-gradient(135deg, rgba(22, 101, 52, 0.06) 0%, rgba(22, 101, 52, 0.02) 100%)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 40, height: 40, borderRadius: 10, background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#166534' }}>
              <Banknote size={22} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#0f172a' }}>
                Offline Balance Settlement
              </h3>
              <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                Option C • Direct Seller Settlement
              </div>
            </div>
          </div>

          <button onClick={onClose} style={{ background: 'transparent', border: 'none', color: '#64748b', cursor: 'pointer' }}>
            <X size={22} />
          </button>
        </div>

        {/* Content */}
        <div style={{ padding: '20px 24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
          {/* Amount Box */}
          <div style={{
            background: 'linear-gradient(135deg, rgba(217, 119, 6, 0.08) 0%, rgba(217, 119, 6, 0.02) 100%)',
            border: '2px solid #f59e0b',
            borderRadius: 14,
            padding: 16,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}>
            <div>
              <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#b45309', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Remaining Offline Balance Payable
              </span>
              <div style={{ fontSize: '1.75rem', fontWeight: 900, color: '#b45309', margin: '4px 0 0' }}>
                ₹{remainingBalance.toLocaleString('en-IN')}
              </div>
              <span style={{ fontSize: '0.75rem', color: '#78350f' }}>
                Calculated from final measured weight: {tx.finalWeighment} {tx.unit || 'kg'}
              </span>
            </div>

            <div style={{ textAlign: 'right' }}>
              <span style={{ fontSize: '0.7rem', color: '#64748b', display: 'block' }}>Seller Preference</span>
              <span style={{
                fontSize: '0.78rem',
                fontWeight: 700,
                background: '#fef3c7',
                color: '#92400e',
                padding: '3px 8px',
                borderRadius: 6,
                display: 'inline-block',
                marginTop: 2,
              }}>
                {sellerPref === 'cash' ? 'Cash Only' : (sellerPref === 'upi' ? 'UPI Only' : 'Cash or UPI')}
              </span>
            </div>
          </div>

          {/* Method Selection (if seller allows either) */}
          {sellerPref === 'either' ? (
            <div>
              <label style={{ fontSize: '0.825rem', fontWeight: 700, color: '#334155', display: 'block', marginBottom: 8 }}>
                Select Your Payment Mode:
              </label>
              <div className="sb-resp-grid-2" style={{ gap: 10 }}>
                <div
                  onClick={() => setMethod('upi')}
                  style={{
                    border: method === 'upi' ? '2px solid #166534' : '1px solid #cbd5e1',
                    background: method === 'upi' ? '#f0fdf4' : '#ffffff',
                    borderRadius: 10,
                    padding: '12px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    cursor: 'pointer',
                  }}
                >
                  <Smartphone size={20} color="#2563eb" />
                  <div>
                    <strong style={{ fontSize: '0.85rem', display: 'block', color: '#0f172a' }}>UPI Transfer</strong>
                    <span style={{ fontSize: '0.72rem', color: '#64748b' }}>GPay, PhonePe, Paytm, QR</span>
                  </div>
                </div>

                <div
                  onClick={() => setMethod('cash')}
                  style={{
                    border: method === 'cash' ? '2px solid #166534' : '1px solid #cbd5e1',
                    background: method === 'cash' ? '#f0fdf4' : '#ffffff',
                    borderRadius: 10,
                    padding: '12px',
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    cursor: 'pointer',
                  }}
                >
                  <Banknote size={20} color="#166534" />
                  <div>
                    <strong style={{ fontSize: '0.85rem', display: 'block', color: '#0f172a' }}>Cash on Pickup</strong>
                    <span style={{ fontSize: '0.72rem', color: '#64748b' }}>Physical currency note handover</span>
                  </div>
                </div>
              </div>
            </div>
          ) : null}

          {/* Case B: UPI Payment Details */}
          {method === 'upi' && (
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: '0.78rem', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Seller Verified UPI Details
              </div>

              {/* Payee Name & UPI ID */}
              <div className={upiQrCodeUrl ? 'sb-resp-split-qr' : undefined}>
                <div>
                  <div style={{ marginBottom: 8 }}>
                    <span style={{ fontSize: '0.72rem', color: '#64748b', display: 'block' }}>Verified Payee Name</span>
                    <strong style={{ fontSize: '0.9rem', color: '#0f172a' }}>{payeeName}</strong>
                  </div>

                  {upiId ? (
                    <div>
                      <span style={{ fontSize: '0.72rem', color: '#64748b', display: 'block' }}>Seller UPI ID</span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
                        <code style={{ background: '#ffffff', border: '1px solid #cbd5e1', padding: '4px 8px', borderRadius: 6, fontSize: '0.85rem', fontWeight: 600, color: '#166534' }}>
                          {upiId}
                        </code>
                        <button
                          type="button"
                          onClick={handleCopyUpi}
                          style={{
                            padding: '4px 10px',
                            background: copied ? '#dcfce7' : '#e2e8f0',
                            color: copied ? '#166534' : '#334155',
                            border: 'none',
                            borderRadius: 6,
                            fontSize: '0.75rem',
                            fontWeight: 600,
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                        >
                          {copied ? <Check size={12} /> : <Copy size={12} />} {copied ? 'Copied' : 'Copy'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                      (Seller will show their UPI QR code in person at pickup)
                    </span>
                  )}
                </div>

                {/* QR Code thumbnail if available */}
                {(upiQrCodeUrl || (rawQrUrl && qrImgError)) && (
                  <div style={{ textAlign: 'center' }}>
                    <div style={{ width: 110, height: 110, border: '1px solid #cbd5e1', borderRadius: 10, background: '#fff', padding: 4, margin: '0 auto', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                      {upiQrCodeUrl ? (
                        <img
                          src={upiQrCodeUrl}
                          alt="Seller UPI QR"
                          style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                          onError={() => setQrImgError(true)}
                        />
                      ) : (
                        <div style={{ color: '#64748b', fontSize: '0.68rem', padding: 6, textAlign: 'center' }}>
                          <QrCode size={20} style={{ margin: '0 auto 4px' }} />
                          QR unavailable
                        </div>
                      )}
                    </div>
                    <span style={{ fontSize: '0.68rem', color: '#64748b', marginTop: 4, display: 'block' }}>
                      {upiQrCodeUrl ? 'Scan to Pay' : 'Use UPI ID'}
                    </span>
                  </div>
                )}
              </div>

              {/* UTR Input */}
              <div>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, color: '#1e293b', display: 'block', marginBottom: 4 }}>
                  Enter UPI Transaction Reference / UTR Number *
                </label>
                <input
                  type="text"
                  className={`form-input ${utrError ? 'form-input-error' : ''}`}
                  placeholder="e.g. 432198765432 (12-digit UTR from your bank/app)"
                  value={transactionRef}
                  onChange={e => {
                    const cleaned = e.target.value.replace(/\s+/g, '')
                    setTransactionRef(cleaned)
                    if (utrError || e.target.value !== cleaned) {
                      setUtrError(e.target.value !== cleaned ? 'Spaces are not allowed in UTR / transaction reference' : validateUtrReference(cleaned, { required: true }))
                    }
                  }}
                  onBlur={() => setUtrError(validateUtrReference(transactionRef, { required: true }))}
                  aria-invalid={Boolean(utrError)}
                  style={{ height: 38, fontSize: '0.85rem' }}
                />
                {utrError && <div className="form-error">{utrError}</div>}
                <span style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 4, display: 'block' }}>
                  Locate the 12-digit UPI Ref/UTR in your Google Pay, PhonePe, Paytm or BHIM receipt.
                </span>
              </div>

              {/* Proof / Screenshot Upload */}
              <div>
                <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155', display: 'block', marginBottom: 4 }}>
                  Upload Payment Screenshot (Optional)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  style={{ display: 'none' }}
                  onChange={handleFileChange}
                />
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    style={{
                      padding: '6px 14px',
                      borderRadius: 8,
                      border: '1px solid #cbd5e1',
                      background: '#fff',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Upload size={14} /> {file ? 'Change Proof' : 'Attach Screenshot'}
                  </button>
                  {file && (
                    <span style={{ fontSize: '0.75rem', color: '#166534', fontWeight: 600 }}>
                      ✓ {file.name}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Case A: Cash Payment Instructions */}
          {method === 'cash' && (
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                <Banknote size={20} color="#166534" style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <strong style={{ fontSize: '0.88rem', color: '#0f172a', display: 'block' }}>
                    Cash Payment at Scrap Pickup
                  </strong>
                  <p style={{ fontSize: '0.8rem', color: '#475569', margin: '4px 0 0', lineHeight: 1.45 }}>
                    Please hand over exact cash of <b>₹{remainingBalance.toLocaleString('en-IN')}</b> directly to <b>{payeeName}</b> at the time of scrap pickup. After handing over cash, click "Confirm Cash Handed Over". The seller will verify receipt on their portal to finalize the deal.
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* Optional Notes */}
          <div>
            <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#475569', display: 'block', marginBottom: 4 }}>
              Notes for Seller (Optional)
            </label>
            <input
              type="text"
              className="form-input"
              placeholder="e.g. Handed cash to pickup driver Mr. Ramesh"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              style={{ height: 36, fontSize: '0.8rem' }}
            />
          </div>

          {/* Notice */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.74rem', color: '#64748b' }}>
            <ShieldCheck size={14} color="#166534" />
            <span>Strict Rule: Offline payments require seller confirmation before completion.</span>
          </div>

          {/* Actions */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 10, paddingTop: 4 }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={submitting}
              onClick={handleSubmit}
              style={{
                background: '#166534',
                borderColor: '#166534',
                fontWeight: 700,
                padding: '9px 20px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              {submitting ? (
                <>
                  <Loader2 size={16} className="sb-spin" /> Submitting...
                </>
              ) : (
                <>
                  {method === 'upi' ? 'Submit UPI Payment Reference' : 'Confirm Cash Handed Over'}
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
