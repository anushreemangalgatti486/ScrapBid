import React, { useState, useRef, useEffect } from 'react'
import {
  X,
  CreditCard,
  Building,
  Banknote,
  QrCode,
  Copy,
  Check,
  Upload,
  ShieldCheck,
  Loader2,
  AlertCircle,
  FileCheck,
  ArrowRight,
  ExternalLink,
  Smartphone,
  Info
} from 'lucide-react'
import { paymentAPI } from '../../services/api'
import { getReconciled } from '../../utils/reconciledTransaction'
import { getImageUrl } from '../../utils/imageUrl'
import { validateUtrReference, validateBankName, collapseSpaces } from '../../utils/validation'
import toast from 'react-hot-toast'

// Helper to load Razorpay checkout script dynamically
let razorpayScriptLoaded = false
function loadRazorpayScript() {
  return new Promise((resolve, reject) => {
    if (razorpayScriptLoaded && window.Razorpay) return resolve()
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.onload = () => {
      razorpayScriptLoaded = true
      resolve()
    }
    script.onerror = () => reject(new Error('Failed to load Razorpay checkout SDK'))
    document.body.appendChild(script)
  })
}

export default function BuyerPaymentModal({ isOpen, onClose, tx, onPaymentSuccess }) {
  const [paymentMethod, setPaymentMethod] = useState('upi') // 'upi' | 'bank_transfer' | 'cash'
  const [upiApp, setUpiApp] = useState('gpay') // 'gpay' | 'phonepe' | 'paytm' | 'bhim' | 'qr'
  const [submitting, setSubmitting] = useState(false)

  // Bank Transfer Form state
  const [bankName, setBankName] = useState('')
  const [utrNumber, setUtrNumber] = useState('')
  const [bankErrors, setBankErrors] = useState({})
  const [transferType, setTransferType] = useState('IMPS')
  const [bankFile, setBankFile] = useState(null)
  const [bankFilePreview, setBankFilePreview] = useState(null)
  const [qrImgError, setQrImgError] = useState(false)

  // Cash Form state
  const [cashNotes, setCashNotes] = useState('Cash handed over in full at scrap yard after physical weighment.')

  // Clipboard copy state
  const [copiedField, setCopiedField] = useState(null)
  const fileInputRef = useRef(null)

  const rawSellerQrUrl = tx?.sellerPaymentInfo?.upiQrCodeUrl || ''

  useEffect(() => {
    setQrImgError(false)
  }, [tx?._id, rawSellerQrUrl])

  if (!isOpen || !tx) return null

  // Single-source-of-truth values from backend reconciled record
  const r = getReconciled(tx)
  const isAdvanceStage = !r.isAdvancePaidVerified
  const ratePerKg = r.ratePerKg
  const initialQty = r.initialQuantity
  const verifiedWeight = r.effectiveWeight
  const materialValue = r.scrapValue
  const buyerCommissionRate = r.buyerCommissionRate
  const buyerCommission = r.buyerCommission
  const totalBuyerPayable = r.totalBuyerPayable
  const advancePct = r.advancePercentage

  const advanceAmount = r.buyerAdvanceAmount
  const remainingBalance = r.buyerOutstandingBalance

  // Amount due for THIS modal execution
  const amountToPay = isAdvanceStage ? advanceAmount : remainingBalance
  const currentStage = isAdvanceStage ? 'advance' : 'balance'
  const orderId = tx.orderId || `ORD-${new Date().getFullYear()}-${String(tx._id).slice(-5).toUpperCase()}`

  // Seller payment details snapshot
  const sellerInfo = tx.sellerPaymentInfo || {}
  const sellerName = tx.seller?.businessName || tx.seller?.name || sellerInfo.businessName || 'Verified Scrap Seller'
  const sellerAccountHolder = sellerInfo.accountHolderName || sellerName
  const sellerUpiId = sellerInfo.upiId || ''
  const sellerQrUrl = !qrImgError && rawSellerQrUrl ? getImageUrl(rawSellerQrUrl) : ''
  const sellerBankName = sellerInfo.bankName || 'State Bank of India'
  const sellerAccountNum = sellerInfo.accountNumber || '382901239845'
  const sellerIfsc = sellerInfo.ifscCode || 'SBIN0004521'

  const copyToClipboard = (text, fieldName) => {
    if (!text) return
    navigator.clipboard.writeText(text)
    setCopiedField(fieldName)
    toast.success(`Copied ${fieldName} to clipboard`)
    setTimeout(() => setCopiedField(null), 2000)
  }

  const handleFileChange = (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/') && file.type !== 'application/pdf') {
      toast.error('Only image or PDF receipts are supported')
      return
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error('Receipt file size must be under 10MB')
      return
    }
    setBankFile(file)
    if (file.type.startsWith('image/')) {
      const reader = new FileReader()
      reader.onload = () => setBankFilePreview(reader.result)
      reader.readAsDataURL(file)
    } else {
      setBankFilePreview(null)
    }
  }

  // 1. Pay via UPI (Razorpay Checkout with Simulated test fallback)
  const handlePayUPI = async () => {
    setSubmitting(true)
    try {
      const res = await paymentAPI.createOrder(tx._id, upiApp, currentStage)
      const { orderId: rzpOrderId, amount, currency, keyId, isSimulated } = res.data

      // If simulated order in development / test keys
      if (isSimulated || keyId === 'rzp_test_simulated' || !keyId || keyId === 'rzp_test_your_key_id') {
        const mockRes = await paymentAPI.mockPay({
          transactionId: tx._id,
          paymentMethod: 'upi',
          upiApp,
          stage: currentStage,
        })
        if (mockRes.data.transaction) {
          const successMsg = isAdvanceStage
            ? `${advancePct}% Advance of ₹${amountToPay.toLocaleString('en-IN')} paid successfully via UPI (${upiApp.toUpperCase()})! Scrap collection authorized.`
            : `Remaining balance of ₹${amountToPay.toLocaleString('en-IN')} paid successfully via UPI! Order completed.`
          toast.success(successMsg)
          if (onPaymentSuccess) onPaymentSuccess(mockRes.data.transaction)
          onClose()
        }
        return
      }

      // Load live Razorpay SDK
      await loadRazorpayScript()

      const rzp = new window.Razorpay({
        key: keyId,
        amount: amount,
        currency: currency || 'INR',
        order_id: rzpOrderId,
        name: 'ScrapBid Marketplace',
        description: isAdvanceStage
          ? `${advancePct}% Advance Deposit — ${tx.material?.name || 'Scrap Material'}`
          : `Final Balance Settlement — ${tx.material?.name || 'Scrap Material'}`,
        image: '/favicon.ico',
        prefill: {
          name: tx.buyer?.name || '',
          email: tx.buyer?.email || '',
          contact: tx.buyer?.phone || '',
        },
        notes: {
          transactionId: String(tx._id),
          orderId: orderId,
          stage: currentStage,
          verifiedWeight: `${verifiedWeight} kg`,
          ratePerKg: `₹${ratePerKg}/kg`,
        },
        theme: {
          color: '#166534',
          backdrop_color: 'rgba(15, 23, 42, 0.75)',
        },
        handler: async (response) => {
          try {
            const verifyRes = await paymentAPI.verify({
              transactionId: tx._id,
              razorpayOrderId: response.razorpay_order_id,
              razorpayPaymentId: response.razorpay_payment_id,
              razorpaySignature: response.razorpay_signature,
              paymentMethod: 'upi',
              stage: currentStage,
            })
            if (verifyRes.data.verified || verifyRes.data.transaction) {
              const successMsg = isAdvanceStage
                ? `${advancePct}% Advance of ₹${amountToPay.toLocaleString('en-IN')} verified! Ready for scrap collection.`
                : `Remaining balance of ₹${amountToPay.toLocaleString('en-IN')} verified! Order completed.`
              toast.success(successMsg)
              if (onPaymentSuccess) onPaymentSuccess(verifyRes.data.transaction)
              onClose()
            } else {
              toast.error('Payment signature verification failed. Please contact support.')
            }
          } catch (err) {
            toast.error(err.response?.data?.message || 'Payment verification failed.')
          }
        },
        modal: {
          ondismiss: () => {
            setSubmitting(false)
            toast('Payment window closed.', { icon: 'ℹ️' })
          },
        },
      })

      rzp.on('payment.failed', (resp) => {
        toast.error(`Payment failed: ${resp.error?.description || 'Transaction declined.'}`)
        setSubmitting(false)
      })

      rzp.open()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to initiate UPI payment.')
    } finally {
      setSubmitting(false)
    }
  }

  // 2. Pay via Bank Transfer (NEFT / IMPS)
  const handlePayBankTransfer = async (e) => {
    e?.preventDefault()
    const cleanUtr = utrNumber.trim()
    const cleanBank = collapseSpaces(bankName)
    let utrErr = validateUtrReference(cleanUtr, { required: true })
    if (!utrErr && cleanUtr.length < 6) {
      utrErr = 'Bank UTR / Reference number must be at least 6 characters'
    }
    const bankErr = cleanBank ? validateBankName(cleanBank, { required: false }) : ''
    if (utrErr || bankErr) {
      setBankErrors({ utrNumber: utrErr, bankName: bankErr })
      toast.error(utrErr || bankErr)
      return
    }

    setBankErrors({})
    setSubmitting(true)
    try {
      const formData = new FormData()
      formData.append('transactionId', tx._id)
      formData.append('utrNumber', cleanUtr)
      formData.append('senderBankName', cleanBank || 'Direct Transfer')
      formData.append('transferType', transferType)
      formData.append('amountPaid', amountToPay)
      formData.append('stage', currentStage)
      if (bankFile) {
        formData.append('evidence', bankFile)
      }

      const res = await paymentAPI.payBankTransfer(formData)
      const successMsg = isAdvanceStage
        ? `${advancePct}% Advance Bank Transfer (₹${amountToPay.toLocaleString('en-IN')}) submitted! Seller notified to confirm.`
        : `Remaining Balance Bank Transfer (₹${amountToPay.toLocaleString('en-IN')}) submitted! Seller notified to confirm.`
      toast.success(successMsg)
      if (onPaymentSuccess) onPaymentSuccess(res.data.transaction)
      onClose()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to submit bank transfer.')
    } finally {
      setSubmitting(false)
    }
  }

  // 3. Pay via Cash (Physical handover after weighment)
  const handlePayCash = async (e) => {
    e?.preventDefault()
    const promptMsg = isAdvanceStage
      ? `Confirm ${advancePct}% Cash Advance deposit of ₹${amountToPay.toLocaleString('en-IN')} agreed/handed over to ${sellerName}?`
      : `Confirm cash payment of remaining balance ₹${amountToPay.toLocaleString('en-IN')} handed over directly to ${sellerName}?`

    if (!window.confirm(promptMsg)) {
      return
    }

    setSubmitting(true)
    try {
      const res = await paymentAPI.payCash({
        transactionId: tx._id,
        amountHandedOver: amountToPay,
        stage: currentStage,
        notes: cashNotes.trim() || (isAdvanceStage ? `${advancePct}% Cash advance deposit` : 'Remaining cash balance handed over after weighment'),
      })
      const successMsg = isAdvanceStage
        ? `${advancePct}% Cash advance recorded! Seller notified to confirm receipt.`
        : `Remaining cash payment recorded! Seller notified to confirm receipt.`
      toast.success(successMsg)
      if (onPaymentSuccess) onPaymentSuccess(res.data.transaction)
      onClose()
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to record cash payment.')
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
          maxWidth: 680,
          width: '100%',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          maxHeight: '92vh',
          border: '1px solid #e2e8f0',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            background: isAdvanceStage
              ? 'linear-gradient(135deg, #1e3a8a 0%, #2563eb 100%)'
              : 'linear-gradient(135deg, #166534 0%, #15803d 100%)',
            color: '#ffffff',
            padding: '20px 24px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <ShieldCheck size={22} color={isAdvanceStage ? '#93c5fd' : '#86efac'} />
              <h2 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 800, letterSpacing: '-0.01em' }}>
                {isAdvanceStage ? `${advancePct}% Advance Payment` : 'Remaining Balance Settlement'}
              </h2>
            </div>
            <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: isAdvanceStage ? '#bfdbfe' : '#bbf7d0' }}>
              Order ID: <strong style={{ color: '#ffffff', fontFamily: 'monospace' }}>{orderId}</strong> · {isAdvanceStage ? `Stage 1 of 2: ${advancePct}% Advance Deposit` : 'Stage 2 of 2: Balance Due After Material Receipt'}
            </p>
          </div>

          <button
            onClick={onClose}
            style={{
              background: 'rgba(255, 255, 255, 0.15)',
              border: 'none',
              borderRadius: '50%',
              width: 34,
              height: 34,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ffffff',
              cursor: 'pointer',
              transition: 'background 0.2s',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Scrollable Body */}
        <div style={{ padding: '24px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
          {/* Section A: Verified Deal Summary Card */}
          <div
            style={{
              background: '#f8fafc',
              border: '1.5px solid #e2e8f0',
              borderRadius: 14,
              padding: 16,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12 }}>
              <div>
                <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', fontWeight: 700, color: '#64748b' }}>
                  Material & Seller
                </span>
                <h3 style={{ margin: '2px 0 0', fontSize: '1.1rem', fontWeight: 800, color: '#0f172a' }}>
                  {tx.material?.name || 'Scrap Material'}
                </h3>
                <div style={{ fontSize: '0.825rem', color: '#475569', marginTop: 2 }}>
                  Seller: <strong>{sellerName}</strong>
                </div>
              </div>

              <div style={{ textAlign: 'right' }}>
                <span style={{ fontSize: '0.72rem', textTransform: 'uppercase', fontWeight: 700, color: isAdvanceStage ? '#1d4ed8' : '#166534' }}>
                  {isAdvanceStage ? `${advancePct}% Advance Due Now` : 'Remaining Balance Due Now'}
                </span>
                <div style={{ fontSize: '1.65rem', fontWeight: 900, color: isAdvanceStage ? '#1d4ed8' : '#166534' }}>
                  ₹{amountToPay.toLocaleString('en-IN')}
                </div>
              </div>
            </div>

            {/* Calculations Breakdown */}
            <div
              className="sb-resp-grid-4"
              style={{
                gap: 8,
                marginTop: 14,
                paddingTop: 14,
                borderTop: '1px solid #e2e8f0',
                background: '#ffffff',
                borderRadius: 10,
                padding: '10px 12px',
              }}
            >
              <div>
                <span style={{ fontSize: '0.7rem', color: '#64748b', display: 'block' }}>
                  {isAdvanceStage ? 'Estimated Quantity' : 'Verified Net Weight'}
                </span>
                <strong style={{ fontSize: '0.875rem', color: '#0f172a' }}>
                  {isAdvanceStage ? `${initialQty} ${tx.unit || 'kg'}` : `${verifiedWeight} ${tx.unit || 'kg'}`}
                </strong>
              </div>
              <div>
                <span style={{ fontSize: '0.7rem', color: '#64748b', display: 'block' }}>
                  Base Scrap Value
                </span>
                <strong style={{ fontSize: '0.875rem', color: '#0f172a' }}>
                  ₹{materialValue.toLocaleString('en-IN')}
                </strong>
              </div>
              <div>
                <span style={{ fontSize: '0.7rem', color: '#166534', display: 'block' }}>
                  Buyer Fee ({buyerCommissionRate}%)
                </span>
                <strong style={{ fontSize: '0.875rem', color: '#166534' }}>
                  +₹{buyerCommission.toLocaleString('en-IN')}
                </strong>
              </div>
              <div style={{ textAlign: 'right' }}>
                <span style={{ fontSize: '0.7rem', color: '#64748b', display: 'block' }}>
                  {isAdvanceStage ? `${advancePct}% Advance Due` : `Balance (Payable ₹${totalBuyerPayable.toLocaleString('en-IN')})`}
                </span>
                <strong style={{ fontSize: '0.875rem', color: isAdvanceStage ? '#1e40af' : '#166534' }}>
                  ₹{amountToPay.toLocaleString('en-IN')}
                </strong>
              </div>
            </div>
          </div>

          {/* Section B: Modern Selectable Payment Methods */}
          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 800, color: '#1e293b', marginBottom: 10 }}>
              Select Payment Method
            </label>

            <div className="sb-resp-grid-3">
              {/* 1. UPI */}
              <div
                onClick={() => setPaymentMethod('upi')}
                style={{
                  border: paymentMethod === 'upi' ? '2px solid #166534' : '1.5px solid #e2e8f0',
                  background: paymentMethod === 'upi' ? '#f0fdf4' : '#ffffff',
                  borderRadius: 12,
                  padding: 14,
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  textAlign: 'center',
                  gap: 8,
                }}
              >
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 10,
                    background: paymentMethod === 'upi' ? '#166534' : '#f1f5f9',
                    color: paymentMethod === 'upi' ? '#ffffff' : '#166534',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Smartphone size={20} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.875rem', color: '#0f172a' }}>UPI / QR</div>
                  <div style={{ fontSize: '0.72rem', color: '#64748b' }}>GPay, PhonePe, Paytm</div>
                </div>
              </div>

              {/* 2. Bank Transfer */}
              <div
                onClick={() => setPaymentMethod('bank_transfer')}
                style={{
                  border: paymentMethod === 'bank_transfer' ? '2px solid #166534' : '1.5px solid #e2e8f0',
                  background: paymentMethod === 'bank_transfer' ? '#f0fdf4' : '#ffffff',
                  borderRadius: 12,
                  padding: 14,
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  textAlign: 'center',
                  gap: 8,
                }}
              >
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 10,
                    background: paymentMethod === 'bank_transfer' ? '#166534' : '#f1f5f9',
                    color: paymentMethod === 'bank_transfer' ? '#ffffff' : '#166534',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Building size={20} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.875rem', color: '#0f172a' }}>Bank Transfer</div>
                  <div style={{ fontSize: '0.72rem', color: '#64748b' }}>IMPS, NEFT, RTGS</div>
                </div>
              </div>

              {/* 3. Cash */}
              <div
                onClick={() => setPaymentMethod('cash')}
                style={{
                  border: paymentMethod === 'cash' ? '2px solid #166534' : '1.5px solid #e2e8f0',
                  background: paymentMethod === 'cash' ? '#f0fdf4' : '#ffffff',
                  borderRadius: 12,
                  padding: 14,
                  cursor: 'pointer',
                  transition: 'all 0.2s',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  textAlign: 'center',
                  gap: 8,
                }}
              >
                <div
                  style={{
                    width: 40,
                    height: 40,
                    borderRadius: 10,
                    background: paymentMethod === 'cash' ? '#166534' : '#f1f5f9',
                    color: paymentMethod === 'cash' ? '#ffffff' : '#166534',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Banknote size={20} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.875rem', color: '#0f172a' }}>Cash on Weighment</div>
                  <div style={{ fontSize: '0.72rem', color: '#64748b' }}>Handover at Yard</div>
                </div>
              </div>
            </div>
          </div>

          {/* Section C: Method Specific Details & Forms */}
          {/* 1. UPI Mode */}
          {paymentMethod === 'upi' && (
            <div style={{ background: '#f8fafc', padding: 16, borderRadius: 12, border: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 12 }}>
                <Smartphone size={16} color="#166534" />
                <span style={{ fontWeight: 700, fontSize: '0.875rem', color: '#0f172a' }}>
                  Pay via Any Supported UPI Application
                </span>
              </div>

              {/* UPI App Selection */}
              <div className="sb-resp-grid-4" style={{ gap: 8, marginBottom: 14 }}>
                {[
                  { id: 'gpay', name: 'Google Pay' },
                  { id: 'phonepe', name: 'PhonePe' },
                  { id: 'paytm', name: 'Paytm' },
                  { id: 'bhim', name: 'BHIM / Any' },
                ].map((app) => (
                  <button
                    key={app.id}
                    type="button"
                    onClick={() => setUpiApp(app.id)}
                    style={{
                      padding: '8px 4px',
                      borderRadius: 8,
                      border: upiApp === app.id ? '2px solid #166534' : '1px solid #cbd5e1',
                      background: upiApp === app.id ? '#ffffff' : '#f1f5f9',
                      fontWeight: 700,
                      fontSize: '0.78rem',
                      color: upiApp === app.id ? '#166534' : '#475569',
                      cursor: 'pointer',
                    }}
                  >
                    {app.name}
                  </button>
                ))}
              </div>

              {/* Seller UPI ID display */}
              {sellerUpiId && (
                <div
                  style={{
                    background: '#ffffff',
                    border: '1px solid #cbd5e1',
                    borderRadius: 8,
                    padding: '8px 12px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 14,
                  }}
                >
                  <div>
                    <span style={{ fontSize: '0.7rem', color: '#64748b', display: 'block' }}>Seller UPI ID</span>
                    <strong style={{ fontSize: '0.85rem', color: '#0f172a', fontFamily: 'monospace' }}>
                      {sellerUpiId}
                    </strong>
                  </div>
                  <button
                    type="button"
                    onClick={() => copyToClipboard(sellerUpiId, 'UPI ID')}
                    style={{
                      border: 'none',
                      background: '#f1f5f9',
                      padding: '4px 8px',
                      borderRadius: 6,
                      fontSize: '0.75rem',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 4,
                      cursor: 'pointer',
                    }}
                  >
                    {copiedField === 'UPI ID' ? <Check size={13} color="#16a34a" /> : <Copy size={13} />}
                    {copiedField === 'UPI ID' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              )}

              {/* QR Code if present */}
              {(sellerQrUrl || (rawSellerQrUrl && qrImgError)) && (
                <div style={{ textAlign: 'center', marginBottom: 14, padding: 10, background: '#ffffff', borderRadius: 8, border: '1px solid #cbd5e1' }}>
                  {sellerQrUrl ? (
                    <>
                      <img
                        src={sellerQrUrl}
                        alt="Seller UPI QR"
                        style={{ width: 140, height: 140, margin: '0 auto', objectFit: 'contain' }}
                        onError={() => setQrImgError(true)}
                      />
                      <p style={{ margin: '6px 0 0', fontSize: '0.75rem', color: '#64748b' }}>
                        Scan with Google Pay, PhonePe, or Paytm
                      </p>
                    </>
                  ) : (
                    <div style={{ padding: '12px 8px', color: '#64748b', fontSize: '0.78rem' }}>
                      <QrCode size={24} style={{ margin: '0 auto 6px' }} />
                      <div>QR image unavailable. {sellerUpiId ? 'Use the Seller UPI ID above or Razorpay UPI below.' : 'Please use Razorpay UPI below.'}</div>
                    </div>
                  )}
                </div>
              )}

              <button
                type="button"
                onClick={handlePayUPI}
                disabled={submitting}
                style={{
                  width: '100%',
                  background: isAdvanceStage ? '#1e40af' : '#166534',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 10,
                  padding: '12px 16px',
                  fontWeight: 700,
                  fontSize: '0.95rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  cursor: 'pointer',
                  boxShadow: isAdvanceStage ? '0 4px 6px -1px rgba(30, 64, 175, 0.2)' : '0 4px 6px -1px rgba(22, 101, 52, 0.2)',
                }}
              >
                {submitting ? <Loader2 size={18} className="sb-spin" /> : <ShieldCheck size={18} />}
                Pay ₹{amountToPay.toLocaleString('en-IN')} via Razorpay UPI ({isAdvanceStage ? '50% Advance' : 'Remaining Balance'})
              </button>
            </div>
          )}

          {/* 2. Bank Transfer Mode */}
          {paymentMethod === 'bank_transfer' && (
            <form onSubmit={handlePayBankTransfer} style={{ background: '#f8fafc', padding: 16, borderRadius: 12, border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Building size={16} color="#166534" />
                <span style={{ fontWeight: 700, fontSize: '0.875rem', color: '#0f172a' }}>
                  Seller Bank Details for IMPS / NEFT Transfer
                </span>
              </div>

              {/* Bank Credentials Card */}
              <div className="sb-resp-grid-2" style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: 10, padding: 12, gap: 10 }}>
                <div>
                  <span style={{ fontSize: '0.7rem', color: '#64748b', display: 'block' }}>Account Holder</span>
                  <strong style={{ fontSize: '0.85rem', color: '#0f172a' }}>{sellerAccountHolder}</strong>
                </div>
                <div>
                  <span style={{ fontSize: '0.7rem', color: '#64748b', display: 'block' }}>Bank Name</span>
                  <strong style={{ fontSize: '0.85rem', color: '#0f172a' }}>{sellerBankName}</strong>
                </div>
                <div>
                  <span style={{ fontSize: '0.7rem', color: '#64748b', display: 'block' }}>Account Number</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <strong style={{ fontSize: '0.85rem', color: '#0f172a', fontFamily: 'monospace' }}>
                      {sellerAccountNum}
                    </strong>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(sellerAccountNum, 'Account Number')}
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 2 }}
                    >
                      {copiedField === 'Account Number' ? <Check size={13} color="#16a34a" /> : <Copy size={13} color="#64748b" />}
                    </button>
                  </div>
                </div>
                <div>
                  <span style={{ fontSize: '0.7rem', color: '#64748b', display: 'block' }}>IFSC Code</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <strong style={{ fontSize: '0.85rem', color: '#0f172a', fontFamily: 'monospace' }}>
                      {sellerIfsc}
                    </strong>
                    <button
                      type="button"
                      onClick={() => copyToClipboard(sellerIfsc, 'IFSC Code')}
                      style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 2 }}
                    >
                      {copiedField === 'IFSC Code' ? <Check size={13} color="#16a34a" /> : <Copy size={13} color="#64748b" />}
                    </button>
                  </div>
                </div>
              </div>

              {/* Form Input: UTR & Transfer Type */}
              <div className="sb-resp-split-1-2">
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#334155', marginBottom: 4 }}>
                    Type
                  </label>
                  <select
                    value={transferType}
                    onChange={(e) => setTransferType(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: '1px solid #cbd5e1',
                      fontSize: '0.85rem',
                      background: '#ffffff',
                    }}
                  >
                    <option value="IMPS">IMPS</option>
                    <option value="NEFT">NEFT</option>
                    <option value="RTGS">RTGS</option>
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#334155', marginBottom: 4 }}>
                    Bank UTR / Transaction Reference Number <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 402910482910 or CMS..."
                    value={utrNumber}
                    onChange={(e) => {
                      const cleaned = e.target.value.replace(/\s+/g, '')
                      setUtrNumber(cleaned)
                      if (e.target.value !== cleaned) {
                        setBankErrors(prev => ({ ...prev, utrNumber: 'Spaces are not allowed in UTR number' }))
                      } else if (bankErrors.utrNumber) {
                        let err = validateUtrReference(cleaned, { required: true })
                        if (!err && cleaned.length < 6) err = 'Bank UTR / Reference number must be at least 6 characters'
                        setBankErrors(prev => ({ ...prev, utrNumber: err }))
                      }
                    }}
                    onBlur={() => {
                      let err = validateUtrReference(utrNumber, { required: true })
                      if (!err && utrNumber.trim().length < 6) err = 'Bank UTR / Reference number must be at least 6 characters'
                      setBankErrors(prev => ({ ...prev, utrNumber: err }))
                    }}
                    aria-invalid={Boolean(bankErrors.utrNumber)}
                    style={{
                      width: '100%',
                      padding: '8px 10px',
                      borderRadius: 8,
                      border: `1px solid ${bankErrors.utrNumber ? '#ef4444' : '#cbd5e1'}`,
                      fontSize: '0.85rem',
                      background: '#ffffff',
                    }}
                  />
                  {bankErrors.utrNumber && <div className="form-error">{bankErrors.utrNumber}</div>}
                </div>
              </div>

              {/* Sender Bank Name */}
              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#334155', marginBottom: 4 }}>
                  Your Bank Name (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. HDFC Bank, ICICI Bank..."
                  value={bankName}
                  onChange={(e) => {
                    const val = e.target.value
                    setBankName(val)
                    if (bankErrors.bankName) {
                      setBankErrors(prev => ({ ...prev, bankName: val.trim() ? validateBankName(val, { required: false }) : '' }))
                    }
                  }}
                  onBlur={() => setBankErrors(prev => ({ ...prev, bankName: bankName.trim() ? validateBankName(bankName, { required: false }) : '' }))}
                  aria-invalid={Boolean(bankErrors.bankName)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: `1px solid ${bankErrors.bankName ? '#ef4444' : '#cbd5e1'}`,
                    fontSize: '0.85rem',
                    background: '#ffffff',
                  }}
                />
                {bankErrors.bankName && <div className="form-error">{bankErrors.bankName}</div>}
              </div>

              {/* Proof Upload */}
              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#334155', marginBottom: 4 }}>
                  Upload Transfer Slip / Screenshot (Optional)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,application/pdf"
                  onChange={handleFileChange}
                  style={{ display: 'none' }}
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: 8,
                    border: '1px dashed #94a3b8',
                    background: '#ffffff',
                    color: '#475569',
                    fontSize: '0.825rem',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    cursor: 'pointer',
                  }}
                >
                  <Upload size={14} />
                  {bankFile ? `Selected: ${bankFile.name}` : 'Click to select payment screenshot or receipt PDF'}
                </button>
              </div>

              <button
                type="submit"
                disabled={submitting}
                style={{
                  width: '100%',
                  background: isAdvanceStage ? '#1e40af' : '#166534',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 10,
                  padding: '12px 16px',
                  fontWeight: 700,
                  fontSize: '0.95rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  cursor: 'pointer',
                }}
              >
                {submitting ? <Loader2 size={18} className="sb-spin" /> : <Check size={18} />}
                Submit Bank Transfer of ₹{amountToPay.toLocaleString('en-IN')} ({isAdvanceStage ? '50% Advance' : 'Remaining Balance'})
              </button>
            </form>
          )}

          {/* 3. Cash Mode */}
          {paymentMethod === 'cash' && (
            <form onSubmit={handlePayCash} style={{ background: '#f8fafc', padding: 16, borderRadius: 12, border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <Banknote size={16} color="#166534" />
                <span style={{ fontWeight: 700, fontSize: '0.875rem', color: '#0f172a' }}>
                  Cash Paid Directly to Seller at Scrap Yard
                </span>
              </div>

              <div
                style={{
                  background: '#fef3c7',
                  border: '1px solid #fde68a',
                  borderRadius: 10,
                  padding: 12,
                  display: 'flex',
                  gap: 10,
                }}
              >
                <Info size={18} color="#b45309" style={{ flexShrink: 0, marginTop: 2 }} />
                <div style={{ fontSize: '0.8rem', color: '#92400e', lineHeight: 1.5 }}>
                  Please ensure you count and hand over exact cash of <strong>₹{amountToPay.toLocaleString('en-IN')}</strong> to <strong>{sellerName}</strong> {isAdvanceStage ? 'as 50% advance before scrap collection' : 'as remaining balance after certified weighment'}. The seller will immediately confirm cash receipt on their ScrapBid dashboard.
                </div>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#334155', marginBottom: 4 }}>
                  Handover Notes (Optional)
                </label>
                <textarea
                  rows={2}
                  value={cashNotes}
                  onChange={(e) => setCashNotes(e.target.value)}
                  style={{
                    width: '100%',
                    padding: '8px 10px',
                    borderRadius: 8,
                    border: '1px solid #cbd5e1',
                    fontSize: '0.85rem',
                    background: '#ffffff',
                    resize: 'none',
                  }}
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                style={{
                  width: '100%',
                  background: isAdvanceStage ? '#1e40af' : '#166534',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 10,
                  padding: '12px 16px',
                  fontWeight: 700,
                  fontSize: '0.95rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  cursor: 'pointer',
                }}
              >
                {submitting ? <Loader2 size={18} className="sb-spin" /> : <Check size={18} />}
                Confirm Cash Handover of ₹{amountToPay.toLocaleString('en-IN')} ({isAdvanceStage ? '50% Advance' : 'Remaining Balance'})
              </button>
            </form>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '14px 24px',
            borderTop: '1px solid #e2e8f0',
            background: '#f8fafc',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.75rem', color: '#64748b' }}>
            <ShieldCheck size={15} color="#166534" />
            256-bit Encrypted Settlement • Verified by ScrapBid
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#64748b',
              fontWeight: 600,
              fontSize: '0.85rem',
              cursor: 'pointer',
            }}
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  )
}
