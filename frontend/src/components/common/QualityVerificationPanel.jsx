import React, { useState, useEffect, useRef } from 'react'
import {
  Camera,
  Upload,
  CheckCircle2,
  AlertTriangle,
  Scale,
  ZoomIn,
  ShieldAlert,
  Clock,
  IndianRupee,
  X,
  Loader2,
  FileWarning,
  Info,
  History,
  ArrowUpRight,
  ThumbsUp,
  ThumbsDown,
  RefreshCw,
} from 'lucide-react'
import { format } from 'date-fns'
import toast from 'react-hot-toast'
import { qualityAPI, paymentAPI } from '../../services/api'
import { getImageUrl } from '../../utils/imageUrl'
import { getReconciled } from '../../utils/reconciledTransaction'

export const QUALITY_ISSUE_OPTIONS = [
  { code: 'material_mismatch', label: 'Material does not match the listing' },
  { code: 'poorer_condition', label: 'Poorer condition than shown' },
  { code: 'excessive_rust', label: 'Excessive rust or corrosion' },
  { code: 'damaged_scrap', label: 'Damaged scrap' },
  { code: 'dirt_contamination', label: 'Dirt or unwanted contamination' },
  { code: 'quantity_size_mismatch', label: 'Quantity or apparent size mismatch (physical weight verification required)' },
  { code: 'other', label: 'Other' },
]

export const QUALITY_STATUS_META = {
  quality_check_pending: { label: 'Quality Check Pending', bg: '#f1f5f9', color: '#475569' },
  no_issue_reported: { label: 'No Issue Reported', bg: '#dcfce7', color: '#166534' },
  quality_verified: { label: 'Quality Verified · No Issue', bg: '#dcfce7', color: '#166534' },
  dispute_open: { label: 'Quality Issue Open', bg: '#fee2e2', color: '#991b1b' },
  seller_response_pending: { label: 'Awaiting Seller Response', bg: '#fef3c7', color: '#92400e' },
  seller_accepted: { label: 'Seller Proposal · Awaiting Buyer Confirmation', bg: '#dbeafe', color: '#1e40af' },
  seller_rejected: { label: 'Seller Rejected · Buyer Review / Escalation', bg: '#fee2e2', color: '#991b1b' },
  admin_review: { label: 'Escalated to Admin Review', bg: '#fef2f2', color: '#b91c1c' },
  adjustment_approved: { label: 'Price Adjustment Approved', bg: '#dcfce7', color: '#166534' },
  adjustment_rejected: { label: 'Dispute Rejected · Original Terms Stand', bg: '#f1f5f9', color: '#334155' },
}

const issueLabelFor = (code) => QUALITY_ISSUE_OPTIONS.find((i) => i.code === code)?.label || code

const fmtINR = (val) => `₹${Number(val || 0).toLocaleString('en-IN')}`

export default function QualityVerificationPanel({ tx, role = 'buyer', onUpdated, defaultOpenReport = false }) {
  const r = getReconciled(tx)
  const qv = tx?.qualityVerification || {}
  const qStatus = qv.status || 'quality_check_pending'
  const statusMeta = QUALITY_STATUS_META[qStatus] || QUALITY_STATUS_META.quality_check_pending

  const originalListing = qv.originalListing || {}
  const origImgUrl = getImageUrl(originalListing.imageUrl || tx?.material?.images?.[0] || '')
  const actualImages = Array.isArray(qv.actualImages) ? qv.actualImages : []
  const [selectedActualIdx, setSelectedActualIdx] = useState(0)

  // Zoom Lightbox
  const [zoomImg, setZoomImg] = useState(null)

  // Buyer upload actual scrap image state (camera capture only)
  const [pendingFiles, setPendingFiles] = useState([])
  const [pendingPreviews, setPendingPreviews] = useState([])
  const [photoCaption, setPhotoCaption] = useState('')
  const [uploadingPhotos, setUploadingPhotos] = useState(false)
  const cameraInputRef = useRef(null)

  // Live WebRTC Camera Modal state
  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraError, setCameraError] = useState('')
  const [cameraStarting, setCameraStarting] = useState(false)
  const [facingMode, setFacingMode] = useState('environment')
  const videoRef = useRef(null)
  const streamRef = useRef(null)

  // Buyer report discrepancy form state
  const [showReportForm, setShowReportForm] = useState(defaultOpenReport)
  const [selectedIssues, setSelectedIssues] = useState(Array.isArray(qv.reportedIssues) ? qv.reportedIssues : [])
  const [buyerComments, setBuyerComments] = useState(qv.buyerComments || '')
  const [requestedDeduction, setRequestedDeduction] = useState(
    qv.financialAdjustment?.requestedDeduction ? String(qv.financialAdjustment.requestedDeduction) : ''
  )
  const [reportError, setReportError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  // Seller response state
  const [sellerAction, setSellerAction] = useState('propose_adjustment')
  const [sellerExplanation, setSellerExplanation] = useState('')
  const [sellerProposedFinal, setSellerProposedFinal] = useState('')
  const [sellerError, setSellerError] = useState('')

  // Escalation / Buyer proposal / Admin resolution state
  const [escalationReason, setEscalationReason] = useState('')
  const [showEscalateBox, setShowEscalateBox] = useState(false)
  const [adminDecision, setAdminDecision] = useState('approve_adjustment')
  const [adminApprovedDeduction, setAdminApprovedDeduction] = useState(
    String(qv.sellerResponse?.proposedDeduction || qv.financialAdjustment?.requestedDeduction || 0)
  )
  const [adminExplanation, setAdminExplanation] = useState('')

  // Refund settlement state
  const [refundMethod, setRefundMethod] = useState('upi')
  const [refundRef, setRefundRef] = useState('')

  useEffect(() => {
    setSelectedActualIdx(0)
  }, [actualImages.length])

  useEffect(() => {
    return () => {
      pendingPreviews.forEach((p) => {
        if (p?.url?.startsWith('blob:')) URL.revokeObjectURL(p.url)
      })
    }
  }, [pendingPreviews])

  const stopCameraStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try { t.stop() } catch {}
      })
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
  }

  const startCameraStream = async (preferredFacing = facingMode) => {
    setCameraError('')
    setCameraStarting(true)
    stopCameraStream()

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      setCameraStarting(false)
      setCameraError('Live browser camera is unavailable in this context (HTTPS or localhost is required).')
      return
    }

    const attempts = [
      { video: { facingMode: { ideal: preferredFacing } }, audio: false },
      { video: { facingMode: preferredFacing }, audio: false },
      { video: true, audio: false },
    ]

    let acquired = null
    let lastErr = null
    for (const constraints of attempts) {
      try {
        acquired = await navigator.mediaDevices.getUserMedia(constraints)
        if (acquired) break
      } catch (err) {
        lastErr = err
        if (err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError') {
          break
        }
      }
    }

    setCameraStarting(false)

    if (!acquired) {
      const msg =
        lastErr?.name === 'NotAllowedError' || lastErr?.name === 'PermissionDeniedError'
          ? 'Camera permission was denied. Allow camera access in your browser address bar and retry.'
          : lastErr?.name === 'NotFoundError' || lastErr?.name === 'DevicesNotFoundError'
            ? 'No camera device was detected on this device.'
            : lastErr?.name === 'NotReadableError'
              ? 'Your camera is currently busy or used by another app. Close other camera apps and retry.'
              : lastErr?.message || 'Unable to access camera.'
      setCameraError(msg)
      return
    }

    streamRef.current = acquired
    if (videoRef.current) {
      videoRef.current.srcObject = acquired
      videoRef.current.play().catch(() => {})
    }
  }

  const isMobileTouchDevice = () =>
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent || '') ||
    (window.matchMedia?.('(pointer: coarse)')?.matches && window.innerWidth <= 900)

  const openCameraModal = () => {
    if (isMobileTouchDevice() || !navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      cameraInputRef.current?.click()
      return
    }
    setCameraOpen(true)
    startCameraStream(facingMode)
  }

  const closeCameraModal = () => {
    stopCameraStream()
    setCameraOpen(false)
    setCameraError('')
  }

  const handleFlipCamera = () => {
    const nextFacing = facingMode === 'environment' ? 'user' : 'environment'
    setFacingMode(nextFacing)
    startCameraStream(nextFacing)
  }

  const handleCaptureFrame = () => {
    const video = videoRef.current
    if (!video || !streamRef.current) {
      toast.error('Camera stream is not ready yet.')
      return
    }
    const width = video.videoWidth || 1280
    const height = video.videoHeight || 720
    if (!width || !height) {
      toast.error('Waiting for camera frame. Please try again.')
      return
    }
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const ctx = canvas.getContext('2d')
    ctx.drawImage(video, 0, 0, width, height)
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          toast.error('Failed to capture image from camera.')
          return
        }
        const capturedFile = new File([blob], `scrap-camera-${Date.now()}.jpg`, { type: 'image/jpeg' })
        handleFilesSelected([capturedFile])
        closeCameraModal()
        toast.success('Photo captured! Click "Save Photo(s)" to upload.')
      },
      'image/jpeg',
      0.9
    )
  }

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current && !videoRef.current.srcObject) {
      videoRef.current.srcObject = streamRef.current
      videoRef.current.play().catch(() => {})
    }
  }, [cameraOpen, cameraStarting])

  useEffect(() => {
    return () => stopCameraStream()
  }, [])

  if (!tx) return null

  const origAmt = r.originalScrapValue || 0
  const approvedDeduction = r.approvedQualityDeduction || 0
  const finalScrapTotal = r.scrapValue || 0
  const isLocked = ['COMPLETED', 'CANCELLED'].includes(r.unifiedStatus) || tx.orderStatus === 'COMPLETED'
  const activeActualImg = actualImages[selectedActualIdx] || actualImages[0] || null
  const resolvedActualUrl = activeActualImg?.url ? getImageUrl(activeActualImg.url) : ''

  const compressImageIfNeeded = async (file) => {
    if (!file || file.size <= 1.8 * 1024 * 1024) return file
    return new Promise((resolve) => {
      const img = new Image()
      const objUrl = URL.createObjectURL(file)
      img.onload = () => {
        try {
          const maxDim = 1600
          const scale = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim))
          const w = Math.max(1, Math.round((img.width || 1200) * scale))
          const h = Math.max(1, Math.round((img.height || 900) * scale))
          const canvas = document.createElement('canvas')
          canvas.width = w
          canvas.height = h
          const ctx = canvas.getContext('2d')
          ctx.drawImage(img, 0, 0, w, h)
          canvas.toBlob(
            (blob) => {
              URL.revokeObjectURL(objUrl)
              if (!blob) return resolve(file)
              const cleanName = (file.name || `camera-${Date.now()}`).replace(/\.[^.]+$/, '') + '.jpg'
              resolve(new File([blob], cleanName, { type: 'image/jpeg' }))
            },
            'image/jpeg',
            0.85
          )
        } catch {
          URL.revokeObjectURL(objUrl)
          resolve(file)
        }
      }
      img.onerror = () => {
        URL.revokeObjectURL(objUrl)
        resolve(file)
      }
      img.src = objUrl
    })
  }

  const handleFilesSelected = async (fileList) => {
    const incomingRaw = Array.from(fileList || []).filter((f) =>
      /^image\//i.test(f.type) || /\.(jpeg|jpg|png|webp|heic|heif)$/i.test(f.name)
    )
    if (incomingRaw.length === 0) {
      toast.error('Capture a valid camera image (JPG, PNG, or WEBP).')
      return
    }
    const tooLarge = incomingRaw.find((f) => f.size > 25 * 1024 * 1024)
    if (tooLarge) {
      toast.error(`"${tooLarge.name}" is too large (max 25MB raw photo).`)
      return
    }
    const processed = await Promise.all(incomingRaw.map(compressImageIfNeeded))
    const stillOver5Mb = processed.find((f) => f.size > 5 * 1024 * 1024)
    if (stillOver5Mb) {
      toast.error(`"${stillOver5Mb.name}" exceeds 5MB even after optimization.`)
      return
    }
    const combined = [...pendingFiles, ...processed].slice(0, 5)
    const nextPreviews = combined.map((f) => ({ name: f.name, url: URL.createObjectURL(f) }))
    pendingPreviews.forEach((p) => p?.url?.startsWith('blob:') && URL.revokeObjectURL(p.url))
    setPendingFiles(combined)
    setPendingPreviews(nextPreviews)
  }

  const clearPendingFile = (idx) => {
    const nextFiles = pendingFiles.filter((_, i) => i !== idx)
    const removed = pendingPreviews[idx]
    if (removed?.url?.startsWith('blob:')) URL.revokeObjectURL(removed.url)
    setPendingFiles(nextFiles)
    setPendingPreviews(pendingPreviews.filter((_, i) => i !== idx))
  }

  const handleUploadActualPhotos = async () => {
    if (pendingFiles.length === 0) {
      toast.error('Please capture at least one actual scrap photo using Use Camera first.')
      return
    }
    setUploadingPhotos(true)
    try {
      const fd = new FormData()
      pendingFiles.forEach((file) => fd.append('images', file))
      if (photoCaption.trim()) fd.append('caption', photoCaption.trim())
      const res = await qualityAPI.uploadImages(tx._id, fd)
      toast.success(res.data?.message || 'Actual scrap photo(s) uploaded to cloud evidence.')
      pendingPreviews.forEach((p) => p?.url?.startsWith('blob:') && URL.revokeObjectURL(p.url))
      setPendingFiles([])
      setPendingPreviews([])
      setPhotoCaption('')
      onUpdated?.(res.data?.transaction)
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to upload scrap image.')
    } finally {
      setUploadingPhotos(false)
    }
  }

  const handleVerifyNoIssue = async () => {
    if (!window.confirm('Confirm scrap matches the original listing and no quality issue exists?')) return
    setSubmitting(true)
    try {
      const res = await qualityAPI.verifyOk(tx._id, 'Buyer verified quality matches listing.')
      toast.success(res.data?.message || 'Quality verified successfully.')
      onUpdated?.(res.data?.transaction)
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to verify quality.')
    } finally {
      setSubmitting(false)
    }
  }

  const toggleIssue = (code) => {
    setSelectedIssues((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]))
    setReportError('')
  }

  const handleSubmitIssueReport = async (e) => {
    e.preventDefault()
    if (selectedIssues.length === 0) {
      setReportError('Select at least one quality issue observed.')
      return
    }
    if (selectedIssues.includes('other') && buyerComments.trim().length < 5) {
      setReportError('Describe the "Other" quality issue in at least 5 characters.')
      return
    }
    if (actualImages.length === 0 && pendingFiles.length === 0) {
      setReportError('Capture at least one actual scrap photograph using Use Camera before reporting.')
      return
    }
    const dedNum = requestedDeduction.trim() === '' ? 0 : Number(requestedDeduction)
    if (!Number.isFinite(dedNum) || dedNum < 0 || dedNum > origAmt) {
      setReportError(`Requested deduction must be between ₹0 and ${fmtINR(origAmt)}.`)
      return
    }

    setSubmitting(true)
    setReportError('')
    try {
      const fd = new FormData()
      fd.append('reportedIssues', JSON.stringify(selectedIssues))
      fd.append('buyerComments', buyerComments.trim())
      fd.append('requestedDeduction', String(Math.round(dedNum)))
      pendingFiles.forEach((f) => fd.append('images', f))

      const res = await qualityAPI.reportIssue(tx._id, fd)
      toast.success(res.data?.message || 'Quality issue reported.')
      pendingPreviews.forEach((p) => p?.url?.startsWith('blob:') && URL.revokeObjectURL(p.url))
      setPendingFiles([])
      setPendingPreviews([])
      setShowReportForm(false)
      onUpdated?.(res.data?.transaction)
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to submit quality report.'
      setReportError(msg)
      toast.error(msg)
    } finally {
      setSubmitting(false)
    }
  }

  const handleSellerSubmit = async (e) => {
    e.preventDefault()
    setSellerError('')

    const payload = { action: sellerAction, explanation: sellerExplanation.trim() }
    if ((sellerAction === 'reject' || sellerAction === 'propose_adjustment') && payload.explanation.length < 5) {
      setSellerError('Provide a clear explanation (minimum 5 characters).')
      return
    }
    if (sellerAction === 'propose_adjustment') {
      const targetFinal = Number(sellerProposedFinal)
      if (!Number.isFinite(targetFinal) || targetFinal < 0 || targetFinal > origAmt) {
        setSellerError(`Revised scrap total must be between ₹0 and ${fmtINR(origAmt)}.`)
        return
      }
      payload.proposedFinalAmount = Math.round(targetFinal)
    }

    if (sellerAction === 'accept' && !window.confirm('Accept the reported quality issue? If buyer requested a deduction, accepting agrees to finalize it.')) {
      return
    }

    setSubmitting(true)
    try {
      const res = await qualityAPI.sellerRespond(tx._id, payload)
      toast.success(res.data?.message || 'Response submitted.')
      setSellerExplanation('')
      onUpdated?.(res.data?.transaction)
    } catch (err) {
      const msg = err.response?.data?.message || 'Failed to submit response.'
      setSellerError(msg)
      toast.error(msg)
    } finally {
      setSubmitting(false)
    }
  }

  const handleBuyerProposalDecision = async (decision) => {
    const label = decision === 'accept'
      ? `Accept Seller's revised amount of ${fmtINR(qv.sellerResponse?.proposedFinalAmount)}?`
      : 'Reject proposal and escalate this quality dispute to Admin review?'
    if (!window.confirm(label)) return

    setSubmitting(true)
    try {
      const res = await qualityAPI.buyerRespondProposal(tx._id, { decision })
      toast.success(res.data?.message || 'Decision recorded.')
      onUpdated?.(res.data?.transaction)
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to record decision.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleEscalateToAdmin = async () => {
    setSubmitting(true)
    try {
      const res = await qualityAPI.escalate(
        tx._id,
        escalationReason.trim() || 'Unable to reach agreement on scrap quality or price adjustment.'
      )
      toast.success(res.data?.message || 'Dispute escalated to Admin.')
      setShowEscalateBox(false)
      setEscalationReason('')
      onUpdated?.(res.data?.transaction)
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to escalate dispute.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleAdminResolve = async (e) => {
    e.preventDefault()
    if (adminExplanation.trim().length < 5) {
      toast.error('Please enter a mandatory final decision explanation (min 5 characters).')
      return
    }
    const dedNum = adminDecision === 'reject_dispute' ? 0 : Number(adminApprovedDeduction || 0)
    if (!Number.isFinite(dedNum) || dedNum < 0 || dedNum > origAmt) {
      toast.error(`Deduction must be between ₹0 and ${fmtINR(origAmt)}.`)
      return
    }
    if (!window.confirm(`Finalize Admin decision (${adminDecision.replace('_', ' ')}) with deduction ${fmtINR(dedNum)}?`)) {
      return
    }

    setSubmitting(true)
    try {
      const res = await qualityAPI.adminResolveDispute(tx._id, {
        decision: adminDecision,
        approvedDeduction: Math.round(dedNum),
        explanation: adminExplanation.trim(),
      })
      toast.success(res.data?.message || 'Admin decision recorded.')
      setAdminExplanation('')
      onUpdated?.(res.data?.transaction)
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to resolve dispute.')
    } finally {
      setSubmitting(false)
    }
  }

  const handleProcessRefund = async () => {
    if (!window.confirm(`Mark excess advance ${fmtINR(r.excessAdvanceAmount)} as settled (${refundMethod})?`)) return
    setSubmitting(true)
    try {
      const res = await paymentAPI.processRefund(tx._id, {
        method: refundMethod,
        settlementType: refundMethod === 'credit_adjustment' ? 'credited' : 'processed',
        reference: refundRef.trim() || undefined,
      })
      toast.success(res.data?.message || 'Excess advance refund recorded.')
      setRefundRef('')
      onUpdated?.(res.data?.transaction)
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to process refund.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      style={{
        background: '#ffffff',
        border: r.isQualityDisputeOpen ? '1.5px solid #fca5a5' : '1px solid var(--border-light, #e2e8f0)',
        borderRadius: 14,
        padding: 18,
        marginBottom: 16,
      }}
    >
      {/* ── Panel Header & Status Badge ── */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div
            style={{
              width: 36,
              height: 36,
              borderRadius: 10,
              background: '#eff6ff',
              color: '#1e40af',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
            }}
          >
            <Camera size={18} />
          </div>
          <div>
            <h4 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800, color: '#0f172a' }}>
              Verify Scrap Quality &amp; Condition Comparison
            </h4>
            <p style={{ margin: '2px 0 0', fontSize: '0.78rem', color: '#64748b' }}>
              Compare Seller's immutable original listing image against Buyer's actual yard inspection photo(s).
            </p>
          </div>
        </div>

        <span
          style={{
            padding: '5px 12px',
            borderRadius: 999,
            background: statusMeta.bg,
            color: statusMeta.color,
            fontSize: '0.75rem',
            fontWeight: 800,
          }}
        >
          {statusMeta.label}
        </span>
      </div>

      {/* ── Side-by-Side Image Comparison Grid ── */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
          gap: 14,
          marginBottom: 14,
        }}
      >
        {/* Left: Original Seller Listing Image */}
        <div style={{ border: '1px solid #cbd5e1', borderRadius: 12, padding: 12, background: '#f8fafc' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: '0.74rem', fontWeight: 800, textTransform: 'uppercase', color: '#166534', background: '#dcfce7', padding: '3px 8px', borderRadius: 6 }}>
              Original Listing Image (Immutable)
            </span>
            {origImgUrl && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setZoomImg({ url: origImgUrl, title: 'Original Listing Image (Seller Evidence)' })}
                style={{ padding: '4px 8px', fontSize: '0.74rem' }}
              >
                <ZoomIn size={14} /> Zoom
              </button>
            )}
          </div>

          <div
            style={{
              height: 210,
              borderRadius: 10,
              background: '#e2e8f0',
              overflow: 'hidden',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: origImgUrl ? 'zoom-in' : 'default',
            }}
            onClick={() => origImgUrl && setZoomImg({ url: origImgUrl, title: 'Original Listing Image (Seller Evidence)' })}
          >
            {origImgUrl ? (
              <img
                src={origImgUrl}
                alt="Original Seller Scrap Listing"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                onError={(e) => {
                  e.currentTarget.style.display = 'none'
                }}
              />
            ) : (
              <span style={{ fontSize: '0.8rem', color: '#64748b' }}>No original image uploaded</span>
            )}
          </div>

          <div style={{ marginTop: 10, fontSize: '0.78rem', color: '#334155', lineHeight: 1.45 }}>
            <div>
              <strong>Material:</strong> {originalListing.materialName || tx.material?.name || 'Scrap Lot'} ({originalListing.category || tx.material?.category || 'General'})
            </div>
            {(originalListing.materialType || tx.material?.materialType || originalListing.grade || tx.material?.grade) && (
              <div>
                <strong>Type / Grade:</strong> {originalListing.materialType || tx.material?.materialType || '—'} · Grade {originalListing.grade || tx.material?.grade || '—'}
              </div>
            )}
            {(originalListing.description || tx.material?.description) && (
              <div style={{ marginTop: 4, color: '#475569' }}>
                <strong>Listing Desc:</strong> {originalListing.description || tx.material?.description}
              </div>
            )}
          </div>
        </div>

        {/* Right: Buyer Actual Scrap Image */}
        <div style={{ border: '1px solid #cbd5e1', borderRadius: 12, padding: 12, background: '#f8fafc' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
            <span style={{ fontSize: '0.74rem', fontWeight: 800, textTransform: 'uppercase', color: '#1e40af', background: '#dbeafe', padding: '3px 8px', borderRadius: 6 }}>
              Actual Scrap Image ({actualImages.length})
            </span>
            {resolvedActualUrl && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setZoomImg({ url: resolvedActualUrl, title: 'Actual Scrap Image (Buyer Inspection)' })}
                style={{ padding: '4px 8px', fontSize: '0.74rem' }}
              >
                <ZoomIn size={14} /> Zoom
              </button>
            )}
          </div>

          <div
            style={{
              height: 210,
              borderRadius: 10,
              background: '#e2e8f0',
              overflow: 'hidden',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: resolvedActualUrl ? 'zoom-in' : 'default',
            }}
            onClick={() => resolvedActualUrl && setZoomImg({ url: resolvedActualUrl, title: 'Actual Scrap Image (Buyer Inspection)' })}
          >
            {resolvedActualUrl ? (
              <img
                src={resolvedActualUrl}
                alt="Actual Scrap Delivered or Collected"
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            ) : (
              <div style={{ textAlign: 'center', padding: 16, color: '#64748b', fontSize: '0.8rem' }}>
                <Camera size={24} style={{ marginBottom: 6, opacity: 0.6 }} />
                <div>No actual scrap photo uploaded yet.</div>
              </div>
            )}
          </div>

          {actualImages.length > 1 && (
            <div style={{ display: 'flex', gap: 6, marginTop: 8, overflowX: 'auto' }}>
              {actualImages.map((img, i) => (
                <button
                  key={img._id || i}
                  type="button"
                  onClick={() => setSelectedActualIdx(i)}
                  style={{
                    padding: 0,
                    border: selectedActualIdx === i ? '2px solid #2563eb' : '1px solid #cbd5e1',
                    borderRadius: 6,
                    width: 44,
                    height: 44,
                    overflow: 'hidden',
                    flexShrink: 0,
                    cursor: 'pointer',
                  }}
                >
                  <img src={getImageUrl(img.url)} alt={`Actual #${i + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </button>
              ))}
            </div>
          )}

          <div style={{ marginTop: 10, fontSize: '0.78rem', color: '#334155', lineHeight: 1.45 }}>
            {activeActualImg?.uploadedAt ? (
              <>
                <div>
                  <strong>Uploaded:</strong> {format(new Date(activeActualImg.uploadedAt), 'dd MMM yyyy, hh:mm a')}
                </div>
                {activeActualImg.caption && (
                  <div style={{ color: '#475569' }}>
                    <strong>Caption:</strong> {activeActualImg.caption}
                  </div>
                )}
              </>
            ) : (
              <span style={{ color: '#64748b' }}>Upload at seller yard during collection/inspection.</span>
            )}
          </div>
        </div>
      </div>

      {/* ── Advisory Comparison & Physical Verification Notice (No Fake AI) ── */}
      <div
        style={{
          background: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: 10,
          padding: '10px 14px',
          fontSize: '0.78rem',
          color: '#475569',
          display: 'flex',
          alignItems: 'flex-start',
          gap: 8,
          marginBottom: 14,
        }}
      >
        <Info size={16} color="#2563eb" style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <strong>Visual Inspection Advisory:</strong>{' '}
          {qv.aiAnalysis?.available && qv.aiAnalysis?.summary
            ? qv.aiAnalysis.summary
            : 'No automated vision AI provider is active on this server — perform side-by-side manual inspection using the photos above. Photos do not measure physical weight, alloy composition, or exact market value; physical scale weighment remains mandatory.'}
        </div>
      </div>

      {/* ── Buyer Upload Actual Photo Section ── */}
      {role === 'buyer' && !isLocked && (
        <div
          style={{
            border: '1px dashed #93c5fd',
            background: '#eff6ff',
            borderRadius: 12,
            padding: 14,
            marginBottom: 14,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <div>
              <strong style={{ fontSize: '0.86rem', color: '#1e3a8a' }}>Capture Actual Scrap Photos</strong>
              <p style={{ margin: '2px 0 0', fontSize: '0.76rem', color: '#1e40af' }}>
                Take a live photo using your camera (max 5 photos). Stored permanently in Cloudinary alongside listing evidence.
              </p>
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                style={{ display: 'none' }}
                onChange={(e) => {
                  handleFilesSelected(e.target.files)
                  e.target.value = ''
                }}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={openCameraModal}
                style={{ background: '#1e40af', borderColor: '#1e40af', display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <Camera size={14} /> Use Camera
              </button>
            </div>
          </div>

          {pendingPreviews.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
                {pendingPreviews.map((p, i) => (
                  <div key={p.url} style={{ position: 'relative', width: 72, height: 72, borderRadius: 8, overflow: 'hidden', border: '1px solid #bfdbfe' }}>
                    <img src={p.url} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    <button
                      type="button"
                      aria-label="Remove preview"
                      onClick={() => clearPendingFile(i)}
                      style={{
                        position: 'absolute',
                        top: 2,
                        right: 2,
                        width: 20,
                        height: 20,
                        borderRadius: '50%',
                        border: 'none',
                        background: 'rgba(15, 23, 42, 0.75)',
                        color: '#ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        cursor: 'pointer',
                      }}
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <input
                  type="text"
                  value={photoCaption}
                  onChange={(e) => setPhotoCaption(e.target.value)}
                  placeholder="Optional inspection note (e.g. Heavy rust on underside)..."
                  style={{ flex: '1 1 220px', padding: '7px 10px', borderRadius: 8, border: '1px solid #bfdbfe', fontSize: '0.8rem' }}
                />
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={uploadingPhotos}
                  onClick={handleUploadActualPhotos}
                >
                  {uploadingPhotos ? <Loader2 size={14} className="sb-spin" /> : <Upload size={14} />}
                  Save Photo(s)
                </button>
              </div>
            </div>
          )}

          {/* Buyer Action Triggers */}
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12, paddingTop: 10, borderTop: '1px solid #dbeafe' }}>
            {!r.isQualityDisputeOpen && qStatus !== 'quality_verified' && qStatus !== 'adjustment_approved' && (
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ background: '#166534', borderColor: '#166534' }}
                onClick={handleVerifyNoIssue}
                disabled={submitting}
              >
                <CheckCircle2 size={14} /> Quality Matches Listing (No Issue)
              </button>
            )}
            {qStatus !== 'adjustment_approved' && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ color: '#b91c1c', borderColor: '#fca5a5', background: '#fef2f2' }}
                onClick={() => setShowReportForm((s) => !s)}
              >
                <FileWarning size={14} /> {showReportForm ? 'Hide Quality Issue Form' : 'Report a Quality Issue'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* ── Buyer Discrepancy Reporting Form ── */}
      {role === 'buyer' && !isLocked && showReportForm && qStatus !== 'adjustment_approved' && (
        <form
          onSubmit={handleSubmitIssueReport}
          style={{
            background: '#fef2f2',
            border: '1.5px solid #fca5a5',
            borderRadius: 12,
            padding: 16,
            marginBottom: 14,
          }}
        >
          <h5 style={{ margin: '0 0 10px', fontSize: '0.92rem', fontWeight: 800, color: '#991b1b' }}>
            Report Scrap Quality Discrepancy
          </h5>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: 8, marginBottom: 12 }}>
            {QUALITY_ISSUE_OPTIONS.map((opt) => (
              <label
                key={opt.code}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                  background: '#ffffff',
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: selectedIssues.includes(opt.code) ? '1.5px solid #dc2626' : '1px solid #fecaca',
                  fontSize: '0.8rem',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={selectedIssues.includes(opt.code)}
                  onChange={() => toggleIssue(opt.code)}
                  style={{ marginTop: 2 }}
                />
                <span>{opt.label}</span>
              </label>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12, marginBottom: 10 }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4, color: '#7f1d1d' }}>
                Requested Price Deduction (₹, optional)
              </label>
              <input
                type="number"
                min="0"
                max={origAmt}
                step="1"
                value={requestedDeduction}
                onChange={(e) => setRequestedDeduction(e.target.value)}
                placeholder={`Max ${fmtINR(origAmt)}`}
                style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #fca5a5', boxSizing: 'border-box' }}
              />
              <span style={{ fontSize: '0.72rem', color: '#7f1d1d' }}>
                Final deduction only takes effect when Seller agrees or Admin resolves.
              </span>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4, color: '#7f1d1d' }}>
                Inspection Comments / Evidence Details
              </label>
              <textarea
                rows={2}
                value={buyerComments}
                onChange={(e) => setBuyerComments(e.target.value)}
                placeholder="Describe visible rust, damaged stock, contamination, or grade mismatch..."
                style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #fca5a5', boxSizing: 'border-box' }}
              />
            </div>
          </div>

          {reportError && <div style={{ color: '#b91c1c', fontSize: '0.8rem', fontWeight: 700, marginBottom: 8 }}>{reportError}</div>}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowReportForm(false)}>
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary btn-sm"
              style={{ background: '#dc2626', borderColor: '#dc2626', fontWeight: 700 }}
              disabled={submitting}
            >
              {submitting ? <Loader2 size={14} className="sb-spin" /> : <AlertTriangle size={14} />}
              Submit Discrepancy Report
            </button>
          </div>
        </form>
      )}

      {/* ── Active Discrepancy Summary (Visible to Buyer, Seller & Admin) ── */}
      {(qv.reportedIssues?.length > 0 || qStatus !== 'quality_check_pending') && qStatus !== 'quality_verified' && (
        <div
          style={{
            background: '#fffbeb',
            border: '1px solid #fde68a',
            borderRadius: 12,
            padding: 14,
            marginBottom: 14,
          }}
        >
          <div style={{ fontWeight: 800, fontSize: '0.86rem', color: '#92400e', marginBottom: 6 }}>
            Reported Quality Differences &amp; Claims
          </div>
          {qv.reportedIssues?.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
              {qv.reportedIssues.map((code) => (
                <span
                  key={code}
                  style={{
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#991b1b',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    padding: '3px 8px',
                    borderRadius: 6,
                  }}
                >
                  • {issueLabelFor(code)}
                </span>
              ))}
            </div>
          )}
          {qv.buyerComments && (
            <p style={{ margin: '0 0 6px', fontSize: '0.82rem', color: '#78350f' }}>
              <strong>Buyer Comments:</strong> "{qv.buyerComments}"
            </p>
          )}
          {qv.sellerResponse?.action && qv.sellerResponse.action !== 'none' && (
            <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#1e3a8a' }}>
              <strong>Seller Response ({qv.sellerResponse.action.replace('_', ' ')}):</strong>{' '}
              "{qv.sellerResponse.explanation || 'No explanation entered'}"
              {qv.sellerResponse.proposedFinalAmount != null && (
                <> — Proposed Revised Total: <strong>{fmtINR(qv.sellerResponse.proposedFinalAmount)}</strong></>
              )}
            </p>
          )}
          {qv.adminDecision?.decision && qv.adminDecision.decision !== 'none' && (
            <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#14532d' }}>
              <strong>Admin Decision ({qv.adminDecision.decision.replace('_', ' ')}):</strong>{' '}
              "{qv.adminDecision.explanation}"
            </p>
          )}
        </div>
      )}

      {/* ── Buyer Response to Seller Proposal OR Escalation ── */}
      {role === 'buyer' && !isLocked && qStatus === 'seller_accepted' && qv.sellerResponse?.proposedFinalAmount != null && (
        <div
          style={{
            background: '#eff6ff',
            border: '1.5px solid #93c5fd',
            borderRadius: 12,
            padding: 14,
            marginBottom: 14,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div>
            <strong style={{ fontSize: '0.9rem', color: '#1e3a8a' }}>
              Seller Proposed Revised Scrap Amount: {fmtINR(qv.sellerResponse.proposedFinalAmount)}
            </strong>
            <p style={{ margin: '2px 0 0', fontSize: '0.8rem', color: '#1e40af' }}>
              Deduction of {fmtINR(qv.sellerResponse.proposedDeduction)} from {fmtINR(origAmt)}. Accept to finalize settlement, or reject &amp; escalate to Admin.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ background: '#166534', borderColor: '#166534' }}
              disabled={submitting}
              onClick={() => handleBuyerProposalDecision('accept')}
            >
              <ThumbsUp size={14} /> Accept Revised Amount
            </button>
            <button
              type="button"
              className="btn btn-danger btn-sm"
              disabled={submitting}
              onClick={() => handleBuyerProposalDecision('reject')}
            >
              <ThumbsDown size={14} /> Reject &amp; Escalate to Admin
            </button>
          </div>
        </div>
      )}

      {/* ── Seller Response Controls ── */}
      {role === 'seller' && !isLocked && ['dispute_open', 'seller_response_pending', 'seller_rejected'].includes(qStatus) && (
        <form
          onSubmit={handleSellerSubmit}
          style={{
            background: '#fffbeb',
            border: '1.5px solid #f59e0b',
            borderRadius: 12,
            padding: 16,
            marginBottom: 14,
          }}
        >
          <h5 style={{ margin: '0 0 8px', fontSize: '0.92rem', fontWeight: 800, color: '#92400e' }}>
            Seller Quality Issue Response (Winning Bid ₹{r.ratePerKg}/{tx.unit || 'kg'} Remains Locked)
          </h5>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
            {[
              { id: 'propose_adjustment', label: 'Propose Revised Amount' },
              { id: 'accept', label: 'Accept Buyer Claim' },
              { id: 'reject', label: 'Reject Issue' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`btn btn-sm ${sellerAction === opt.id ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => {
                  setSellerAction(opt.id)
                  setSellerError('')
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            {sellerAction === 'propose_adjustment' && (
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>
                  Proposed Final Scrap Amount (₹) — Original: {fmtINR(origAmt)}
                </label>
                <input
                  type="number"
                  min="0"
                  max={origAmt}
                  step="1"
                  required
                  value={sellerProposedFinal}
                  onChange={(e) => setSellerProposedFinal(e.target.value)}
                  placeholder={`e.g. ${Math.max(0, origAmt - (qv.financialAdjustment?.requestedDeduction || 0))}`}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                />
                {sellerProposedFinal !== '' && Number.isFinite(Number(sellerProposedFinal)) && (
                  <span style={{ fontSize: '0.74rem', color: '#92400e' }}>
                    Deduction: {fmtINR(Math.max(0, origAmt - Number(sellerProposedFinal)))}
                  </span>
                )}
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>
                Explanation / Notes {sellerAction !== 'accept' ? '*' : '(Optional)'}
              </label>
              <textarea
                rows={2}
                value={sellerExplanation}
                onChange={(e) => setSellerExplanation(e.target.value)}
                placeholder="Explain your response or proposed quality deduction..."
                style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
              />
            </div>
          </div>

          {sellerError && <div style={{ color: '#b91c1c', fontSize: '0.8rem', fontWeight: 700, marginTop: 8 }}>{sellerError}</div>}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
            <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
              {submitting ? <Loader2 size={14} className="sb-spin" /> : <CheckCircle2 size={14} />}
              Submit Seller Response
            </button>
          </div>
        </form>
      )}

      {/* ── Buyer / Seller Escalate to Admin Option ── */}
      {(role === 'buyer' || role === 'seller') &&
        !isLocked &&
        ['dispute_open', 'seller_response_pending', 'seller_accepted', 'seller_rejected'].includes(qStatus) && (
          <div style={{ marginBottom: 14 }}>
            {!showEscalateBox ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ color: '#b91c1c', borderColor: '#fca5a5' }}
                onClick={() => setShowEscalateBox(true)}
              >
                <ShieldAlert size={14} /> Disagree? Escalate Quality Dispute to Admin
              </button>
            ) : (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', background: '#fef2f2', padding: 10, borderRadius: 10, border: '1px solid #fecaca' }}>
                <input
                  type="text"
                  value={escalationReason}
                  onChange={(e) => setEscalationReason(e.target.value)}
                  placeholder="Optional reason for escalating to Admin..."
                  style={{ flex: '1 1 220px', padding: '7px 10px', borderRadius: 8, border: '1px solid #fca5a5', fontSize: '0.8rem' }}
                />
                <button type="button" className="btn btn-danger btn-sm" onClick={handleEscalateToAdmin} disabled={submitting}>
                  Escalate to Admin
                </button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowEscalateBox(false)}>
                  Cancel
                </button>
              </div>
            )}
          </div>
        )}

      {/* ── Admin Resolution Panel ── */}
      {role === 'admin' && !isLocked && ['dispute_open', 'seller_response_pending', 'seller_accepted', 'seller_rejected', 'admin_review'].includes(qStatus) && (
        <form
          onSubmit={handleAdminResolve}
          style={{
            background: '#f8fafc',
            border: '2px solid #2563eb',
            borderRadius: 12,
            padding: 16,
            marginBottom: 14,
          }}
        >
          <h5 style={{ margin: '0 0 10px', fontSize: '0.95rem', fontWeight: 800, color: '#1e3a8a' }}>
            Admin Authoritative Quality Dispute Resolution
          </h5>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>
                Admin Decision
              </label>
              <select
                value={adminDecision}
                onChange={(e) => setAdminDecision(e.target.value)}
                style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1' }}
              >
                <option value="approve_adjustment">Approve Quality Price Adjustment</option>
                <option value="custom_adjustment">Set Custom Deduction Amount</option>
                <option value="reject_dispute">Reject Dispute (Keep Original Amount)</option>
              </select>
            </div>

            {adminDecision !== 'reject_dispute' && (
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>
                  Approved Quality Deduction (₹, Max {fmtINR(origAmt)})
                </label>
                <input
                  type="number"
                  min="0"
                  max={origAmt}
                  step="1"
                  value={adminApprovedDeduction}
                  onChange={(e) => setAdminApprovedDeduction(e.target.value)}
                  style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
                />
                <span style={{ fontSize: '0.74rem', color: '#166534', fontWeight: 700 }}>
                  Revised Scrap Total: {fmtINR(Math.max(0, origAmt - Number(adminApprovedDeduction || 0)))}
                </span>
              </div>
            )}

            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, marginBottom: 4 }}>
                Final Admin Decision Explanation *
              </label>
              <textarea
                required
                rows={2}
                value={adminExplanation}
                onChange={(e) => setAdminExplanation(e.target.value)}
                placeholder="Document photographic evidence findings and adjustment rationale..."
                style={{ width: '100%', padding: '8px 10px', borderRadius: 8, border: '1px solid #cbd5e1', boxSizing: 'border-box' }}
              />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 12 }}>
            <button type="submit" className="btn btn-primary btn-sm" disabled={submitting}>
              {submitting ? <Loader2 size={14} className="sb-spin" /> : <CheckCircle2 size={14} />}
              Finalize Admin Resolution
            </button>
          </div>
        </form>
      )}

      {/* ── Price Adjustment & Settlement Calculation Breakdown ── */}
      <div
        style={{
          background: '#f8fafc',
          border: '1px solid #cbd5e1',
          borderRadius: 12,
          padding: 14,
          marginBottom: 14,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.84rem', fontWeight: 800, color: '#0f172a', marginBottom: 10 }}>
          <IndianRupee size={16} color="#166534" />
          Financial Breakdown &amp; Quality Adjustment Ledger
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
          <div>
            <div style={{ fontSize: '0.7rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>Original Scrap Value</div>
            <div style={{ fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>{fmtINR(origAmt)}</div>
          </div>
          <div>
            <div style={{ fontSize: '0.7rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>Approved Deduction</div>
            <div style={{ fontSize: '1rem', fontWeight: 800, color: approvedDeduction > 0 ? '#dc2626' : '#64748b' }}>
              {approvedDeduction > 0 ? `-${fmtINR(approvedDeduction)}` : '₹0'}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '0.7rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>Approved Scrap Total</div>
            <div style={{ fontSize: '1rem', fontWeight: 800, color: '#166534' }}>{fmtINR(finalScrapTotal)}</div>
          </div>
          <div>
            <div style={{ fontSize: '0.7rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>Advance Already Paid</div>
            <div style={{ fontSize: '1rem', fontWeight: 800, color: '#1e40af' }}>{fmtINR(r.buyerAdvancePaidAmount)}</div>
          </div>
          <div>
            <div style={{ fontSize: '0.7rem', color: '#64748b', textTransform: 'uppercase', fontWeight: 700 }}>
              {r.excessAdvanceAmount > 0 ? 'Excess Advance Overpaid' : 'Remaining Balance Due'}
            </div>
            <div style={{ fontSize: '1rem', fontWeight: 900, color: r.excessAdvanceAmount > 0 ? '#b91c1c' : '#166534' }}>
              {r.excessAdvanceAmount > 0 ? fmtINR(r.excessAdvanceAmount) : fmtINR(r.buyerOutstandingBalance)}
            </div>
          </div>
        </div>

        {qv.financialAdjustment?.approvalMethod && qv.financialAdjustment.approvalMethod !== 'none' && (
          <div style={{ marginTop: 8, fontSize: '0.76rem', color: '#166534', fontWeight: 700 }}>
            ✓ Approved via:{' '}
            {qv.financialAdjustment.approvalMethod === 'buyer_seller_agreed'
              ? 'Mutual Agreement (Buyer & Seller)'
              : 'Authoritative Admin Resolution'}
            {qv.financialAdjustment.approvedAt && ` · ${format(new Date(qv.financialAdjustment.approvedAt), 'dd MMM yyyy, hh:mm a')}`}
          </div>
        )}
      </div>

      {/* ── Excess Advance Refund / Credit Explicit Workflow ── */}
      {r.excessAdvanceAmount > 0 && (
        <div
          style={{
            background: r.isRefundPending ? '#fef2f2' : '#f0fdf4',
            border: r.isRefundPending ? '1.5px solid #f87171' : '1.5px solid #86efac',
            borderRadius: 12,
            padding: 14,
            marginBottom: 14,
          }}
        >
          <div style={{ fontWeight: 800, fontSize: '0.88rem', color: r.isRefundPending ? '#991b1b' : '#166534', marginBottom: 4 }}>
            {r.isRefundPending
              ? `Excess Advance Refund / Credit Required: ${fmtINR(r.excessAdvanceAmount)}`
              : `Excess Advance Settled (${(tx.refund?.status || 'processed').toUpperCase()}): ${fmtINR(r.excessAdvanceAmount)}`}
          </div>
          <p style={{ margin: '0 0 10px', fontSize: '0.78rem', color: '#475569' }}>
            Advance already paid ({fmtINR(r.buyerAdvancePaidAmount)}) exceeds the revised buyer payable ({fmtINR(r.totalBuyerPayable)}).
            {tx.refund?.reference && ` Reference: ${tx.refund.reference}.`}
          </p>

          {r.isRefundPending && (role === 'admin' || role === 'seller') && !r.isQualityDisputeOpen && (
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
              <select
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value)}
                style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
              >
                <option value="upi">UPI Refund</option>
                <option value="bank_transfer">Bank Transfer Refund</option>
                <option value="credit_adjustment">Buyer Wallet / Credit Adjustment</option>
              </select>
              <input
                type="text"
                value={refundRef}
                onChange={(e) => setRefundRef(e.target.value)}
                placeholder="UTR / Refund Ref (optional)"
                style={{ padding: '7px 10px', borderRadius: 8, border: '1px solid #cbd5e1', fontSize: '0.8rem' }}
              />
              <button type="button" className="btn btn-primary btn-sm" onClick={handleProcessRefund} disabled={submitting}>
                Mark Refund / Credit Settled
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── Quality Audit Trail Timeline ── */}
      {Array.isArray(qv.auditTrail) && qv.auditTrail.length > 0 && (
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.78rem', fontWeight: 700, color: '#475569', marginBottom: 8 }}>
            <History size={14} /> Quality Verification Audit Trail
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {qv.auditTrail.map((item, idx) => (
              <div
                key={item._id || idx}
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  padding: '8px 10px',
                  fontSize: '0.76rem',
                  color: '#334155',
                  display: 'flex',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 6,
                }}
              >
                <div>
                  <strong style={{ textTransform: 'uppercase', color: '#0f172a' }}>{item.role || 'system'}</strong>
                  {' · '}
                  <span style={{ fontWeight: 700 }}>{item.action?.replace(/_/g, ' ')}</span>
                  {item.notes && <span> — {item.notes}</span>}
                </div>
                <span style={{ color: '#64748b' }}>
                  {item.timestamp ? format(new Date(item.timestamp), 'dd MMM, hh:mm a') : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ── Live Camera Capture Modal ── */}
      {cameraOpen && (
        <div
          onClick={closeCameraModal}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10000,
            background: 'rgba(15, 23, 42, 0.88)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#ffffff',
              borderRadius: 16,
              maxWidth: 640,
              width: '100%',
              maxHeight: '92dvh',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
            }}
          >
            <div style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <Camera size={18} color="#1e40af" />
                <strong style={{ fontSize: '0.95rem' }}>Capture Actual Scrap Photo</strong>
              </div>
              <button type="button" className="btn btn-ghost btn-icon" aria-label="Close camera" onClick={closeCameraModal}>
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: 16, background: '#0f172a', position: 'relative', minHeight: 280, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {cameraError ? (
                <div style={{ color: '#fecaca', textAlign: 'center', padding: 16, maxWidth: 420 }}>
                  <AlertTriangle size={28} style={{ marginBottom: 8 }} />
                  <p style={{ margin: '0 0 12px', fontSize: '0.86rem', color: '#ffffff' }}>{cameraError}</p>
                  <div style={{ display: 'flex', gap: 8, justifyContent: 'center', flexWrap: 'wrap' }}>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      onClick={() => startCameraStream(facingMode)}
                    >
                      <RefreshCw size={14} /> Retry Camera
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        closeCameraModal()
                        cameraInputRef.current?.click()
                      }}
                    >
                      <Camera size={14} /> Device Camera Fallback
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted
                    onLoadedMetadata={(e) => e.currentTarget.play().catch(() => {})}
                    style={{ width: '100%', maxHeight: '52dvh', borderRadius: 10, objectFit: 'contain', background: '#000000' }}
                  />
                  {cameraStarting && (
                    <div style={{ position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: '#ffffff', background: 'rgba(15,23,42,0.7)', gap: 8 }}>
                      <Loader2 size={26} className="sb-spin" />
                      <span style={{ fontSize: '0.84rem' }}>Starting camera...</span>
                    </div>
                  )}
                </>
              )}
            </div>

            {!cameraError && (
              <div style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, background: '#f8fafc', borderTop: '1px solid #e2e8f0' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleFlipCamera}
                  disabled={cameraStarting}
                >
                  <RefreshCw size={14} /> Switch Camera
                </button>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="button" className="btn btn-secondary btn-sm" onClick={closeCameraModal}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    style={{ background: '#166534', borderColor: '#166534', fontWeight: 700 }}
                    onClick={handleCaptureFrame}
                    disabled={cameraStarting}
                  >
                    <Camera size={14} /> Capture Photo
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── Lightbox Modal for Enlarged Image Comparison ── */}
      {zoomImg && (
        <div
          onClick={() => setZoomImg(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 10000,
            background: 'rgba(15, 23, 42, 0.85)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              background: '#ffffff',
              borderRadius: 16,
              maxWidth: 820,
              width: '100%',
              overflow: 'hidden',
            }}
          >
            <div style={{ padding: '12px 16px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #e2e8f0' }}>
              <strong style={{ fontSize: '0.95rem' }}>{zoomImg.title}</strong>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setZoomImg(null)}>
                <X size={18} />
              </button>
            </div>
            <div style={{ padding: 16, background: '#f8fafc', display: 'flex', justifyContent: 'center' }}>
              <img src={zoomImg.url} alt={zoomImg.title} style={{ maxWidth: '100%', maxHeight: '75vh', objectFit: 'contain', borderRadius: 8 }} />
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
