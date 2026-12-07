import React, { useEffect, useState, useRef } from 'react'
import { businessAPI } from '../../services/api'
import { getImageUrl } from '../../utils/imageUrl'
import {
  CreditCard,
  QrCode,
  Smartphone,
  Banknote,
  CheckCircle2,
  AlertCircle,
  Upload,
  Save,
  Building,
  ShieldCheck,
  RefreshCw,
  Info
} from 'lucide-react'
import toast from 'react-hot-toast'

const UPI_REGEX = /^[\w.\-_]{2,256}@[a-zA-Z]{2,64}$/

export default function SellerPaymentPreferences() {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [preferredMethod, setPreferredMethod] = useState('either') // 'cash' | 'upi' | 'bank_transfer' | 'either' | 'all'
  const [upiId, setUpiId] = useState('')
  const [accountHolderName, setAccountHolderName] = useState('')
  const [bankName, setBankName] = useState('')
  const [accountNumber, setAccountNumber] = useState('')
  const [ifscCode, setIfscCode] = useState('')
  const [upiQrCodeUrl, setUpiQrCodeUrl] = useState('')
  const [qrFile, setQrFile] = useState(null)
  const [qrPreview, setQrPreview] = useState(null)
  const [qrRemoved, setQrRemoved] = useState(false)
  const [qrLoadError, setQrLoadError] = useState(false)
  const [upiError, setUpiError] = useState('')
  const fileInputRef = useRef(null)

  useEffect(() => {
    loadPreferences()
  }, [])

  const loadPreferences = async () => {
    setLoading(true)
    try {
      const res = await businessAPI.getPaymentPreferences()
      const prefs = res.data?.paymentPreferences || {}
      const savedQrUrl = prefs.upiQrCodeUrl || ''
      const resolvedQr = savedQrUrl ? getImageUrl(savedQrUrl) : null
      setPreferredMethod(prefs.preferredMethod || 'either')
      setUpiId(prefs.upiId || '')
      setAccountHolderName(prefs.accountHolderName || '')
      setBankName(prefs.bankName || '')
      setAccountNumber(prefs.accountNumber || '')
      setIfscCode(prefs.ifscCode || '')
      setUpiQrCodeUrl(resolvedQr ? savedQrUrl : '')
      setQrPreview(resolvedQr)
      setQrFile(null)
      setQrRemoved(false)
      setQrLoadError(false)
    } catch (err) {
      toast.error('Failed to load payment preferences')
    } finally {
      setLoading(false)
    }
  }

  const handleUpiChange = (val) => {
    setUpiId(val)
    if (val.trim() && !UPI_REGEX.test(val.trim())) {
      setUpiError('Enter a valid UPI ID (e.g. yourname@okhdfcbank or business@upi)')
    } else {
      setUpiError('')
    }
  }

  const handleQrFileSelect = (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!file.type.startsWith('image/')) {
      toast.error('Please upload an image file (PNG, JPG, WEBP)')
      e.target.value = ''
      return
    }

    if (file.size > 5 * 1024 * 1024) {
      toast.error('QR code image file must be less than 5MB')
      e.target.value = ''
      return
    }

    setQrFile(file)
    setQrRemoved(false)
    setQrLoadError(false)
    const reader = new FileReader()
    reader.onload = () => {
      setQrPreview(reader.result)
    }
    reader.onerror = () => {
      toast.error('Failed to read selected QR image')
    }
    reader.readAsDataURL(file)
    e.target.value = ''
  }

  const handleRemoveQr = () => {
    setQrFile(null)
    setQrPreview(null)
    setUpiQrCodeUrl('')
    setQrRemoved(true)
    setQrLoadError(false)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const handleSave = async (e) => {
    e?.preventDefault()

    // Validation
    if (preferredMethod === 'upi') {
      if (!upiId.trim() && !qrFile && !upiQrCodeUrl) {
        toast.error('Please enter a UPI ID or upload a QR Code for UPI Only settlement')
        return
      }
    }

    if (upiId.trim() && !UPI_REGEX.test(upiId.trim())) {
      setUpiError('Invalid UPI ID format')
      toast.error('Please enter a valid UPI ID before saving')
      return
    }

    setSaving(true)
    try {
      const formData = new FormData()
      formData.append('preferredMethod', preferredMethod)
      formData.append('upiId', upiId.trim())
      formData.append('accountHolderName', accountHolderName.trim())
      formData.append('bankName', bankName.trim())
      formData.append('accountNumber', accountNumber.trim())
      formData.append('ifscCode', ifscCode.trim())

      if (qrFile) {
        formData.append('qrCode', qrFile)
      } else if (qrRemoved) {
        formData.append('removeQr', 'true')
      } else if (upiQrCodeUrl && !/^(blob:|data:)/i.test(upiQrCodeUrl)) {
        formData.append('upiQrCodeUrl', upiQrCodeUrl)
      }

      const res = await businessAPI.updatePaymentPreferences(formData)
      toast.success('Payment preferences saved successfully!')
      const savedUrl = res.data?.paymentPreferences?.upiQrCodeUrl || ''
      const resolvedUrl = savedUrl ? getImageUrl(savedUrl) : null
      setUpiQrCodeUrl(resolvedUrl ? savedUrl : '')
      setQrPreview(resolvedUrl)
      setQrFile(null)
      setQrRemoved(false)
      setQrLoadError(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to save payment preferences')
    } finally {
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="card" style={{ padding: 32, textAlign: 'center' }}>
        <RefreshCw size={24} className="sb-spin" style={{ margin: '0 auto 12px', color: '#166534' }} />
        <p style={{ color: 'var(--text-muted)' }}>Loading seller payment preferences...</p>
      </div>
    )
  }

  return (
    <div className="card" style={{ padding: 28, marginTop: 24, border: '1px solid var(--border-medium)', borderRadius: 16 }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 20 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ width: 40, height: 40, borderRadius: 10, background: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#166534' }}>
              <CreditCard size={22} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                Seller Payment & Settlement Preferences
              </h3>
              <p style={{ margin: 0, fontSize: '0.825rem', color: 'var(--text-muted)' }}>
                Configure how buyers settle payment with you after physical weighment (UPI, Bank Transfer, Cash).
              </p>
            </div>
          </div>
        </div>

        <span className="badge badge-green" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <ShieldCheck size={13} /> Verified Settlement
        </span>
      </div>

      {/* Info notice */}
      <div style={{
        background: '#f8fafc',
        border: '1px solid #e2e8f0',
        borderRadius: 12,
        padding: '12px 16px',
        marginBottom: 20,
        display: 'flex',
        alignItems: 'flex-start',
        gap: 10,
      }}>
        <Info size={18} color="#166534" style={{ flexShrink: 0, marginTop: 2 }} />
        <div style={{ fontSize: '0.825rem', color: '#334155', lineHeight: 1.45 }}>
          Buyers pay for scrap materials directly after pickup and actual weight verification. Configure your preferred payment details below.
        </div>
      </div>

      <form onSubmit={handleSave} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        {/* Preferred Payment Method Cards */}
        <div>
          <label style={{ fontSize: '0.875rem', fontWeight: 700, display: 'block', marginBottom: 10, color: 'var(--text-primary)' }}>
            Preferred Offline Payment Method *
          </label>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 12 }}>
            {/* Either Cash or UPI */}
            <div
              onClick={() => setPreferredMethod('either')}
              style={{
                border: preferredMethod === 'either' ? '2px solid #166534' : '1px solid var(--border-medium)',
                background: preferredMethod === 'either' ? '#f0fdf4' : 'var(--bg-card)',
                borderRadius: 12,
                padding: '14px 16px',
                cursor: 'pointer',
                transition: 'all 0.18s ease',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Banknote size={18} color="#166534" />
                  <Smartphone size={18} color="#2563eb" />
                </div>
                {preferredMethod === 'either' && <CheckCircle2 size={18} color="#166534" />}
              </div>
              <strong style={{ display: 'block', fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                Either Cash or UPI
              </strong>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Buyer can choose Cash or UPI at pickup
              </span>
            </div>

            {/* UPI Only */}
            <div
              onClick={() => setPreferredMethod('upi')}
              style={{
                border: preferredMethod === 'upi' ? '2px solid #166534' : '1px solid var(--border-medium)',
                background: preferredMethod === 'upi' ? '#f0fdf4' : 'var(--bg-card)',
                borderRadius: 12,
                padding: '14px 16px',
                cursor: 'pointer',
                transition: 'all 0.18s ease',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <Smartphone size={20} color="#2563eb" />
                {preferredMethod === 'upi' && <CheckCircle2 size={18} color="#166534" />}
              </div>
              <strong style={{ display: 'block', fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                UPI Only
              </strong>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Buyer must pay via UPI (GPay/PhonePe/QR)
              </span>
            </div>

            {/* Cash Only */}
            <div
              onClick={() => setPreferredMethod('cash')}
              style={{
                border: preferredMethod === 'cash' ? '2px solid #166534' : '1px solid var(--border-medium)',
                background: preferredMethod === 'cash' ? '#f0fdf4' : 'var(--bg-card)',
                borderRadius: 12,
                padding: '14px 16px',
                cursor: 'pointer',
                transition: 'all 0.18s ease',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                <Banknote size={20} color="#166534" />
                {preferredMethod === 'cash' && <CheckCircle2 size={18} color="#166534" />}
              </div>
              <strong style={{ display: 'block', fontSize: '0.9rem', color: 'var(--text-primary)' }}>
                Cash Only
              </strong>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                Buyer must settle balance in physical cash
              </span>
            </div>
          </div>
        </div>

        {/* UPI Details Section (Shown for UPI Only or Either) */}
        {preferredMethod !== 'cash' && (
          <div style={{
            background: 'var(--bg-secondary)',
            border: '1px solid var(--border-light)',
            borderRadius: 14,
            padding: 20,
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
          }}>
            <div style={{ fontSize: '0.85rem', fontWeight: 800, color: 'var(--text-primary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Your UPI & Bank Settlement Details
            </div>

            <div className="grid-2" style={{ gap: 16 }}>
              {/* Account Holder / Business Display Name */}
              <div>
                <label className="form-label" style={{ fontWeight: 600, fontSize: '0.825rem' }}>
                  Account Holder / Business Display Name
                </label>
                <div style={{ position: 'relative' }}>
                  <Building size={16} style={{ position: 'absolute', left: 12, top: 12, color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    className="form-input"
                    style={{ paddingLeft: 36 }}
                    placeholder="e.g. Scrap Enterprises Pvt Ltd"
                    value={accountHolderName}
                    onChange={e => setAccountHolderName(e.target.value)}
                  />
                </div>
                <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 4, display: 'block' }}>
                  Displayed to buyers so they verify the payee name before transferring.
                </span>
              </div>

              {/* UPI ID */}
              <div>
                <label className="form-label" style={{ fontWeight: 600, fontSize: '0.825rem' }}>
                  UPI ID (VPA) {preferredMethod === 'upi' ? '*' : '(Optional)'}
                </label>
                <div style={{ position: 'relative' }}>
                  <Smartphone size={16} style={{ position: 'absolute', left: 12, top: 12, color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    className={`form-input ${upiError ? 'form-input-error' : ''}`}
                    style={{ paddingLeft: 36 }}
                    placeholder="e.g. 9876543210@paytm or scrapenterprise@okaxis"
                    value={upiId}
                    onChange={e => handleUpiChange(e.target.value)}
                  />
                </div>
                {upiError ? (
                  <span style={{ fontSize: '0.72rem', color: '#dc2626', marginTop: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                    <AlertCircle size={12} /> {upiError}
                  </span>
                ) : (
                  <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', marginTop: 4, display: 'block' }}>
                    Buyers can copy this ID into Google Pay, PhonePe, Paytm or BHIM.
                  </span>
                )}
              </div>
            </div>

            {/* Bank Transfer Details */}
            <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: 14 }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 10 }}>
                Direct Bank Transfer (IMPS / NEFT) Credentials
              </span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 }}>
                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '0.825rem' }}>Bank Name</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. State Bank of India, HDFC"
                    value={bankName}
                    onChange={e => setBankName(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '0.825rem' }}>Account Number</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. 382901928301"
                    value={accountNumber}
                    onChange={e => setAccountNumber(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '0.825rem' }}>IFSC Code</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. SBIN0004521"
                    value={ifscCode}
                    onChange={e => setIfscCode(e.target.value.toUpperCase())}
                  />
                </div>
              </div>
            </div>

            {/* UPI QR Code Upload */}
            <div>
              <label className="form-label" style={{ fontWeight: 600, fontSize: '0.825rem', marginBottom: 8, display: 'block' }}>
                UPI QR Code Image (Recommended)
              </label>

              <div style={{ display: 'flex', alignItems: 'flex-start', gap: 20, flexWrap: 'wrap' }}>
                {qrPreview ? (
                  <div style={{ position: 'relative', width: 140, height: 140, border: `2px solid ${qrLoadError ? '#fca5a5' : '#86efac'}`, borderRadius: 12, overflow: 'hidden', background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {qrLoadError ? (
                      <div style={{ padding: 10, textAlign: 'center', color: '#dc2626', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                        <AlertCircle size={22} />
                        <span style={{ fontSize: '0.68rem', fontWeight: 600 }}>QR image unavailable. Re-upload image.</span>
                      </div>
                    ) : (
                      <img
                        src={qrPreview}
                        alt="UPI QR Code"
                        style={{ width: '100%', height: '100%', objectFit: 'contain' }}
                        onLoad={() => setQrLoadError(false)}
                        onError={() => setQrLoadError(true)}
                      />
                    )}
                    <button
                      type="button"
                      onClick={handleRemoveQr}
                      style={{
                        position: 'absolute',
                        top: 4,
                        right: 4,
                        background: 'rgba(0,0,0,0.65)',
                        color: '#fff',
                        border: 'none',
                        borderRadius: 6,
                        padding: '2px 6px',
                        fontSize: '0.7rem',
                        cursor: 'pointer',
                      }}
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <div
                    onClick={() => fileInputRef.current?.click()}
                    style={{
                      width: 140,
                      height: 140,
                      border: '2px dashed var(--border-medium)',
                      borderRadius: 12,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      background: 'var(--bg-card)',
                      gap: 6,
                      color: 'var(--text-muted)',
                      textAlign: 'center',
                      padding: 8,
                    }}
                  >
                    <QrCode size={28} color="#166534" />
                    <span style={{ fontSize: '0.72rem', fontWeight: 600 }}>Click to upload QR code</span>
                  </div>
                )}

                <div style={{ flex: 1, minWidth: 200 }}>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    style={{ display: 'none' }}
                    onChange={handleQrFileSelect}
                  />
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => fileInputRef.current?.click()}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  >
                    <Upload size={14} /> {qrPreview ? 'Change QR Image' : 'Upload QR Image'}
                  </button>
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 8 }}>
                    Upload your official PhonePe, GPay, Paytm or BharatPe merchant QR code screenshot. Buyers can scan this at pickup to transfer directly to your account.
                  </p>
                </div>
              </div>
            </div>

            {/* Bank Transfer Details */}
            <div style={{ borderTop: '1px solid var(--border-light)', paddingTop: 14 }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 10 }}>
                Direct Bank Transfer (IMPS / NEFT) Credentials
              </span>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 14 }}>
                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '0.825rem' }}>Bank Name</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. State Bank of India, HDFC"
                    value={bankName}
                    onChange={e => setBankName(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '0.825rem' }}>Account Number</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. 382901928301"
                    value={accountNumber}
                    onChange={e => setAccountNumber(e.target.value)}
                  />
                </div>
                <div>
                  <label className="form-label" style={{ fontWeight: 600, fontSize: '0.825rem' }}>IFSC Code</label>
                  <input
                    type="text"
                    className="form-input"
                    placeholder="e.g. SBIN0004521"
                    value={ifscCode}
                    onChange={e => setIfscCode(e.target.value.toUpperCase())}
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Save Button */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 12, paddingTop: 8 }}>
          <button
            type="submit"
            className="btn btn-primary"
            disabled={saving}
            style={{
              background: '#166534',
              borderColor: '#166534',
              fontWeight: 700,
              padding: '10px 24px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            {saving ? (
              <>
                <RefreshCw size={16} className="sb-spin" /> Saving Preferences...
              </>
            ) : (
              <>
                <Save size={16} /> Save Payment Preferences
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  )
}
