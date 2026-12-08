import React, { useEffect, useState, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Upload,
  CheckCircle2,
  X,
  Plus,
  Eye,
  Laptop,
  Camera,
  Smartphone,
  RefreshCw,
  AlertCircle,
  Image as ImageIcon,
} from 'lucide-react'
import { materialsAPI } from '../../services/api'
import { isMobileDevice } from '../../utils/imageUrl'
import { validateTextLength, validatePositiveNumber, collapseSpaces } from '../../utils/validation'
import toast from 'react-hot-toast'
import './SellerComponents.css'

const CATEGORIES = ['Iron & Steel', 'Copper', 'Aluminium', 'Paper', 'Plastic', 'Wood', 'E-Waste', 'Industrial', 'Other']
const UNITS      = ['kg', 'tonnes', 'pieces']
const STEPS      = ['Material Info', 'Images & Stock', 'Pricing & Auction', 'Review & Publish']

const initForm = {
  // Step 1
  name: '', category: '', materialType: '', grade: '', description: '',
  // Step 2
  images: [], quantity: '', unit: 'tonnes', location: '', stockAvailability: 'available',
  // Step 3
  startingPrice: '', minAcceptablePrice: '', minBidIncrement: '', auctionStartDate: '', auctionEndDate: '', deliveryTerms: '',
  // Step 4
  agreedToTerms: false,
}

/**
 * Live Camera Viewfinder Modal for Laptop / Desktop webcam snapshot
 */
function CameraCaptureModal({ isOpen, onClose, onPhotoCaptured }) {
  const videoRef = useRef(null)
  const [stream, setStream] = useState(null)
  const [capturedBlob, setCapturedBlob] = useState(null)
  const [previewSrc, setPreviewSrc] = useState(null)
  const [cameraError, setCameraError] = useState(null)
  const [facingMode, setFacingMode] = useState('environment')

  useEffect(() => {
    if (!isOpen) {
      if (stream) {
        stream.getTracks().forEach((t) => t.stop())
        setStream(null)
      }
      setCapturedBlob(null)
      setPreviewSrc(null)
      return
    }

    let activeStream = null

    async function startCamera() {
      setCameraError(null)
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error('Camera is not supported on this browser.')
        }
        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facingMode },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        })
        activeStream = mediaStream
        setStream(mediaStream)
        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream
        }
      } catch (err) {
        console.error('Camera access error:', err)
        setCameraError(
          err.message || 'Unable to access camera. Please allow camera permissions in your browser.'
        )
      }
    }

    startCamera()

    return () => {
      if (activeStream) {
        activeStream.getTracks().forEach((t) => t.stop())
      }
    }
  }, [isOpen, facingMode])

  const stopCamera = () => {
    if (stream) {
      stream.getTracks().forEach((t) => t.stop())
      setStream(null)
    }
    if (previewSrc && previewSrc.startsWith('blob:')) {
      URL.revokeObjectURL(previewSrc)
    }
    setCapturedBlob(null)
    setPreviewSrc(null)
  }

  const takeSnapshot = () => {
    if (!videoRef.current) return
    const video = videoRef.current
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth || 640
    canvas.height = video.videoHeight || 480
    const ctx = canvas.getContext('2d')
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)

    canvas.toBlob((blob) => {
      if (!blob) return
      if (previewSrc && previewSrc.startsWith('blob:')) {
        URL.revokeObjectURL(previewSrc)
      }
      setCapturedBlob(blob)
      setPreviewSrc(URL.createObjectURL(blob))
    }, 'image/jpeg', 0.9)
  }

  const handleConfirm = () => {
    if (!capturedBlob) return
    const file = new File([capturedBlob], `scrap_photo_${Date.now()}.jpg`, { type: 'image/jpeg' })
    onPhotoCaptured(file)
    stopCamera()
    onClose()
  }

  const handleRetake = () => {
    if (previewSrc && previewSrc.startsWith('blob:')) {
      URL.revokeObjectURL(previewSrc)
    }
    setCapturedBlob(null)
    setPreviewSrc(null)
  }

  const toggleFacing = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
  }

  if (!isOpen) return null

  return (
    <div className="camera-modal-backdrop" onClick={onClose}>
      <div className="camera-modal-content" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="camera-modal-header">
          <div className="camera-modal-title">
            <Camera size={18} style={{ color: '#22c55e' }} />
            <span>Take Material Photo</span>
          </div>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            style={{ color: '#94a3b8' }}
            onClick={() => {
              stopCamera()
              onClose()
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Viewfinder Area */}
        <div className="camera-viewfinder">
          {cameraError ? (
            <div style={{ padding: 24, textAlign: 'center', color: '#f87171' }}>
              <AlertCircle size={36} style={{ margin: '0 auto 12px' }} />
              <p style={{ margin: 0, fontSize: '0.85rem' }}>{cameraError}</p>
            </div>
          ) : previewSrc ? (
            <img src={previewSrc} alt="Snapped Scrap Material" />
          ) : (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
              <div className="camera-crosshairs" />
            </>
          )}
        </div>

        {/* Controls */}
        <div className="camera-modal-footer">
          {previewSrc ? (
            <>
              <button
                type="button"
                className="btn btn-ghost"
                style={{ color: '#ffffff' }}
                onClick={handleRetake}
              >
                <RefreshCw size={14} /> Retake
              </button>
              <button
                type="button"
                className="btn btn-primary"
                style={{ background: '#16a34a', borderColor: '#16a34a' }}
                onClick={handleConfirm}
              >
                <CheckCircle2 size={15} /> Use This Photo
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ color: '#94a3b8' }}
                onClick={toggleFacing}
                title="Switch Camera"
              >
                Switch Lens
              </button>

              <button
                type="button"
                className="camera-shutter-btn"
                onClick={takeSnapshot}
                title="Capture Photo"
              >
                <Camera size={26} />
              </button>

              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ color: '#94a3b8' }}
                onClick={() => {
                  stopCamera()
                  onClose()
                }}
              >
                Cancel
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export default function SellerAddMaterial({ setTitle }) {
  useEffect(() => setTitle('Add Material'), [setTitle])
  const navigate = useNavigate()
  const [step, setStep] = useState(0)
  const [form, setForm] = useState(initForm)
  const [errors, setErrors] = useState({})
  const [loading, setLoading] = useState(false)
  const [previewUrls, setPreviewUrls] = useState([])
  const previewUrlsRef = useRef([])

  useEffect(() => {
    previewUrlsRef.current = previewUrls
  }, [previewUrls])

  useEffect(() => {
    return () => {
      previewUrlsRef.current.forEach((url) => {
        if (url && url.startsWith('blob:')) URL.revokeObjectURL(url)
      })
    }
  }, [])

  // Modal and Ref states for dual photo choices
  const [showCameraModal, setShowCameraModal] = useState(false)
  const fileInputRef = useRef(null)
  const cameraInputRef = useRef(null)

  const set = (k) => (e) => {
    const val = e.target.type === 'checkbox' ? e.target.checked : e.target.value
    setForm((f) => ({ ...f, [k]: val }))
    if (errors[k]) {
      setErrors((prev) => ({ ...prev, [k]: '' }))
    }
  }

  const handleImageAdd = (e) => {
    const files = Array.from(e.target.files || [])
    if (files.length === 0) return
    if (form.images.length + files.length > 6) {
      toast.error('Maximum 6 images allowed')
      return
    }
    setForm((f) => ({ ...f, images: [...f.images, ...files] }))
    setPreviewUrls((prev) => [...prev, ...files.map((f) => URL.createObjectURL(f))])
    // Reset inputs
    if (fileInputRef.current) fileInputRef.current.value = ''
    if (cameraInputRef.current) cameraInputRef.current.value = ''
  }

  const handleSinglePhotoCaptured = (file) => {
    if (form.images.length >= 6) {
      toast.error('Maximum 6 images allowed')
      return
    }
    setForm((f) => ({ ...f, images: [...f.images, file] }))
    setPreviewUrls((prev) => [...prev, URL.createObjectURL(file)])
    toast.success('Material photo added!')
  }

  const removeImage = (i) => {
    setForm((f) => ({ ...f, images: f.images.filter((_, idx) => idx !== i) }))
    setPreviewUrls((prev) => {
      const target = prev[i]
      if (target && target.startsWith('blob:')) URL.revokeObjectURL(target)
      return prev.filter((_, idx) => idx !== i)
    })
  }

  // Camera Option Trigger
  const handleCameraOptionClick = () => {
    if (form.images.length >= 6) {
      toast.error('Maximum 6 photos allowed. Please remove one to add more.')
      return
    }
    if (isMobileDevice()) {
      // On mobile phones, native camera capture provides the best native shutter experience
      if (cameraInputRef.current) {
        cameraInputRef.current.click()
      }
    } else {
      // On laptops / desktops, open the live webcam capture viewfinder
      setShowCameraModal(true)
    }
  }

  // Laptop / Computer File Upload Trigger
  const handleLaptopUploadClick = () => {
    if (form.images.length >= 6) {
      toast.error('Maximum 6 photos allowed. Please remove one to add more.')
      return
    }
    if (fileInputRef.current) {
      fileInputRef.current.click()
    }
  }

  const validateStep = () => {
    const nextErrors = {}
    if (step === 0) {
      nextErrors.name = validateTextLength(form.name, { required: true, min: 3, max: 120, label: 'Material name' })
      if (!form.category) nextErrors.category = 'Please select a material category'
    }
    if (step === 1) {
      nextErrors.quantity = validatePositiveNumber(form.quantity, { required: true, min: 0.1, label: 'Available quantity' })
      nextErrors.location = validateTextLength(form.location, { required: true, min: 3, max: 200, label: 'Warehouse / pickup location' })
    }
    if (step === 2) {
      nextErrors.startingPrice = validatePositiveNumber(form.startingPrice, { required: true, min: 1, label: 'Starting price' })
      nextErrors.minBidIncrement = validatePositiveNumber(form.minBidIncrement, { required: true, min: 1, label: 'Minimum bid increment' })
      if (form.minAcceptablePrice !== '' && form.minAcceptablePrice !== null && form.minAcceptablePrice !== undefined) {
        nextErrors.minAcceptablePrice = validatePositiveNumber(form.minAcceptablePrice, { required: false, min: 1, label: 'Minimum acceptable price' })
      }
      if (!form.auctionStartDate) {
        nextErrors.auctionStartDate = 'Auction start date & time is required'
      }
      if (!form.auctionEndDate) {
        nextErrors.auctionEndDate = 'Auction end date & time is required'
      } else if (form.auctionStartDate && new Date(form.auctionEndDate) <= new Date(form.auctionStartDate)) {
        nextErrors.auctionEndDate = 'Auction end date must be after start date'
      }
    }
    if (step === 3) {
      if (!form.agreedToTerms) {
        nextErrors.agreedToTerms = 'Please agree to the auction terms before publishing'
      }
    }

    const firstErr = Object.values(nextErrors).find(Boolean)
    if (firstErr) {
      setErrors(nextErrors)
      toast.error(firstErr)
      return false
    }
    setErrors({})
    return true
  }

  const handleNext = () => {
    if (!validateStep()) return
    setStep((s) => s + 1)
  }

  const handleSubmit = async () => {
    if (!validateStep()) return
    setLoading(true)
    try {
      const fd = new FormData()
      // Text fields
      Object.entries(form).forEach(([k, v]) => {
        if (k === 'images') return
        if ((k === 'auctionStartDate' || k === 'auctionEndDate') && v) {
          fd.append(k, new Date(v).toISOString())
        } else if (typeof v === 'string') {
          fd.append(k, collapseSpaces(v))
        } else {
          fd.append(k, v)
        }
      })
      // Images
      form.images.forEach((img) => fd.append('images', img))
      await materialsAPI.create(fd)
      previewUrlsRef.current.forEach((url) => {
        if (url && url.startsWith('blob:')) URL.revokeObjectURL(url)
      })
      setPreviewUrls([])
      toast.success('Material listed successfully!')
      navigate('/seller/materials')
    } catch (err) {
      if (err.response?.data?.errors) {
        setErrors(err.response.data.errors)
      }
      toast.error(err.response?.data?.message || 'Failed to publish listing')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="add-material-page">
      {/* Live Camera Viewfinder Modal */}
      <CameraCaptureModal
        isOpen={showCameraModal}
        onClose={() => setShowCameraModal(false)}
        onPhotoCaptured={handleSinglePhotoCaptured}
      />

      {/* Hidden File Inputs */}
      {/* 1. Laptop / File input (multiple allowed) */}
      <input
        ref={fileInputRef}
        type="file"
        hidden
        accept="image/jpeg,image/png,image/webp,image/jpg"
        multiple
        onChange={handleImageAdd}
      />

      {/* 2. Mobile Camera input (capture="environment" triggers native phone rear camera) */}
      <input
        ref={cameraInputRef}
        type="file"
        hidden
        accept="image/*"
        capture="environment"
        onChange={handleImageAdd}
      />

      {/* Step progress */}
      <div className="wizard-progress">
        {STEPS.map((s, i) => (
          <React.Fragment key={i}>
            <div className={`wizard-progress-step ${i < step ? 'done' : i === step ? 'active' : ''}`}>
              <div className="wp-circle">{i < step ? <CheckCircle2 size={14} /> : i + 1}</div>
              <span className="wp-label">{s}</span>
            </div>
            {i < STEPS.length - 1 && <div className={`wp-line ${i < step ? 'done' : ''}`} />}
          </React.Fragment>
        ))}
      </div>

      {/* Step content */}
      <div className="wizard-card card">
        {/* Step 0: Material Info */}
        {step === 0 && (
          <div className="wizard-step-content">
            <h3 className="step-title">Step 1: Material Information</h3>
            <div className="wizard-form">
              <div className="form-group">
                <label className="form-label">Material Name *</label>
                <input
                  className={`form-input ${errors.name ? 'form-input-error' : ''}`}
                  placeholder="e.g., Sheet Iron Scrap Grade A"
                  value={form.name}
                  onChange={set('name')}
                  aria-invalid={Boolean(errors.name)}
                  required
                />
                {errors.name && <div className="form-error">{errors.name}</div>}
              </div>
              <div className="grid-2" style={{ gap: 12 }}>
                <div className="form-group">
                  <label className="form-label">Category *</label>
                  <select
                    className={`form-input ${errors.category ? 'form-input-error' : ''}`}
                    value={form.category}
                    onChange={set('category')}
                    aria-invalid={Boolean(errors.category)}
                    required
                  >
                    <option value="">Select category</option>
                    {CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  {errors.category && <div className="form-error">{errors.category}</div>}
                </div>
                <div className="form-group">
                  <label className="form-label">Material Type</label>
                  <input
                    className="form-input"
                    placeholder="e.g., HMS 1 & 2, OCC, HDPE"
                    value={form.materialType}
                    onChange={set('materialType')}
                  />
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Grade / Quality</label>
                <input
                  className="form-input"
                  placeholder="e.g., Grade A, Mixed, Prime"
                  value={form.grade}
                  onChange={set('grade')}
                />
              </div>
              <div className="form-group">
                <label className="form-label">Description</label>
                <textarea
                  className="form-input"
                  rows={4}
                  placeholder="Describe the material, its condition and any other relevant details..."
                  value={form.description}
                  onChange={set('description')}
                />
              </div>
            </div>
          </div>
        )}

        {/* Step 1: Images & Stock with Dual Options (Laptop Upload vs Phone Camera) */}
        {step === 1 && (
          <div className="wizard-step-content">
            <h3 className="step-title">Step 2: Images & Stock</h3>
            <div className="wizard-form">
              <div className="form-group">
                <div className="photo-count-info">
                  <label className="form-label" style={{ margin: 0 }}>
                    Material Images (up to 6 photos)
                  </label>
                  <span className="photo-count-pill">
                    {previewUrls.length} / 6 Photos Added
                  </span>
                </div>

                {/* ── Two Photo Choices: Laptop File Upload & Phone Camera ── */}
                <div className="photo-source-selector">
                  {/* Option 1: Laptop Upload */}
                  <div
                    className="photo-source-card laptop"
                    onClick={handleLaptopUploadClick}
                    role="button"
                    tabIndex={0}
                  >
                    <div className="photo-source-icon-wrap">
                      <Laptop size={24} />
                    </div>
                    <div className="photo-source-info">
                      <div className="photo-source-title">
                        <span>Upload from Laptop</span>
                        <Upload size={14} style={{ opacity: 0.7 }} />
                      </div>
                      <div className="photo-source-desc">
                        Browse and upload existing photos from your laptop files or folders
                      </div>
                      <span className="photo-source-badge badge-blue">
                        Laptop / PC
                      </span>
                    </div>
                  </div>

                  {/* Option 2: Phone Camera / Live Camera */}
                  <div
                    className="photo-source-card camera"
                    onClick={handleCameraOptionClick}
                    role="button"
                    tabIndex={0}
                  >
                    <div className="photo-source-icon-wrap">
                      <Camera size={24} />
                    </div>
                    <div className="photo-source-info">
                      <div className="photo-source-title">
                        <span>Take Photo with Camera</span>
                        <Smartphone size={14} style={{ opacity: 0.7 }} />
                      </div>
                      <div className="photo-source-desc">
                        Snap scrap photos directly using your phone camera or web camera
                      </div>
                      <span className="photo-source-badge badge-green">
                        Phone Camera
                      </span>
                    </div>
                  </div>
                </div>

                {/* Photo Previews Grid */}
                <div className="image-upload-grid">
                  {previewUrls.map((url, i) => (
                    <div key={i} className="img-preview-item">
                      <img src={url} alt={`Scrap preview ${i + 1}`} />
                      <span className="img-order-badge">
                        {i === 0 ? 'Cover Photo' : `Photo ${i + 1}`}
                      </span>
                      <button
                        type="button"
                        className="img-remove-btn"
                        onClick={() => removeImage(i)}
                        title="Remove photo"
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}

                  {previewUrls.length < 6 && (
                    <div
                      className="img-add-slot"
                      onClick={handleLaptopUploadClick}
                      style={{ cursor: 'pointer' }}
                    >
                      <Plus size={22} />
                      <span>Add More</span>
                    </div>
                  )}
                </div>

                <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 8 }}>
                  💡 <strong>Tip:</strong> Clear photos showing material purity, thickness, and condition help your scrap auction attract higher bids.
                </p>
              </div>

              <div className="grid-2" style={{ gap: 12 }}>
                <div className="form-group">
                  <label className="form-label">Available Quantity *</label>
                  <input
                    className={`form-input ${errors.quantity ? 'form-input-error' : ''}`}
                    type="number"
                    placeholder="e.g., 15"
                    value={form.quantity}
                    onChange={set('quantity')}
                    min="0.1"
                    step="0.1"
                    aria-invalid={Boolean(errors.quantity)}
                    required
                  />
                  {errors.quantity && <div className="form-error">{errors.quantity}</div>}
                </div>
                <div className="form-group">
                  <label className="form-label">Unit *</label>
                  <select className="form-input" value={form.unit} onChange={set('unit')}>
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Warehouse / Pickup Location *</label>
                <input
                  className={`form-input ${errors.location ? 'form-input-error' : ''}`}
                  placeholder="City, State — e.g., Pune, Maharashtra"
                  value={form.location}
                  onChange={set('location')}
                  aria-invalid={Boolean(errors.location)}
                  required
                />
                {errors.location && <div className="form-error">{errors.location}</div>}
              </div>
              <div className="form-group">
                <label className="form-label">Stock Availability</label>
                <select className="form-input" value={form.stockAvailability} onChange={set('stockAvailability')}>
                  <option value="available">Available Now</option>
                  <option value="upcoming">Upcoming (within 7 days)</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Step 2: Pricing */}
        {step === 2 && (
          <div className="wizard-step-content">
            <h3 className="step-title">Step 3: Pricing & Auction</h3>
            <div className="wizard-form">
              <div className="grid-2" style={{ gap: 12 }}>
                <div className="form-group">
                  <label className="form-label">Starting Price (₹/{form.unit}) *</label>
                  <input
                    className={`form-input ${errors.startingPrice ? 'form-input-error' : ''}`}
                    type="number"
                    placeholder="e.g., 28000"
                    value={form.startingPrice}
                    onChange={set('startingPrice')}
                    min="1"
                    aria-invalid={Boolean(errors.startingPrice)}
                    required
                  />
                  {errors.startingPrice && <div className="form-error">{errors.startingPrice}</div>}
                </div>
                <div className="form-group">
                  <label className="form-label">Min. Bid Increment (₹) *</label>
                  <input
                    className={`form-input ${errors.minBidIncrement ? 'form-input-error' : ''}`}
                    type="number"
                    placeholder="e.g., 500"
                    value={form.minBidIncrement}
                    onChange={set('minBidIncrement')}
                    min="1"
                    aria-invalid={Boolean(errors.minBidIncrement)}
                    required
                  />
                  {errors.minBidIncrement && <div className="form-error">{errors.minBidIncrement}</div>}
                </div>
              </div>
              <div className="form-group confidential-field">
                <label className="form-label">🔒 Minimum Acceptable Price (₹/{form.unit})</label>
                <input
                  className={`form-input ${errors.minAcceptablePrice ? 'form-input-error' : ''}`}
                  type="number"
                  placeholder="Your private reserve price"
                  value={form.minAcceptablePrice}
                  onChange={set('minAcceptablePrice')}
                  min="1"
                  aria-invalid={Boolean(errors.minAcceptablePrice)}
                />
                {errors.minAcceptablePrice && <div className="form-error">{errors.minAcceptablePrice}</div>}
                <p className="form-hint" style={{ color: 'var(--amber-600)', fontWeight: 500 }}>
                  This price is confidential — it is never shown to buyers or included in any public response.
                </p>
              </div>
              <div className="grid-2" style={{ gap: 12 }}>
                <div className="form-group">
                  <label className="form-label">Auction Start Date & Time *</label>
                  <input
                    className={`form-input ${errors.auctionStartDate ? 'form-input-error' : ''}`}
                    type="datetime-local"
                    value={form.auctionStartDate}
                    onChange={set('auctionStartDate')}
                    aria-invalid={Boolean(errors.auctionStartDate)}
                    required
                  />
                  {errors.auctionStartDate && <div className="form-error">{errors.auctionStartDate}</div>}
                </div>
                <div className="form-group">
                  <label className="form-label">Auction End Date & Time *</label>
                  <input
                    className={`form-input ${errors.auctionEndDate ? 'form-input-error' : ''}`}
                    type="datetime-local"
                    value={form.auctionEndDate}
                    onChange={set('auctionEndDate')}
                    aria-invalid={Boolean(errors.auctionEndDate)}
                    required
                  />
                  {errors.auctionEndDate && <div className="form-error">{errors.auctionEndDate}</div>}
                </div>
              </div>
              <div className="form-group">
                <label className="form-label">Pickup / Delivery Terms</label>
                <textarea
                  className="form-input"
                  rows={3}
                  placeholder="e.g., Buyer arranges pickup. Weighment at buyer's premises."
                  value={form.deliveryTerms}
                  onChange={set('deliveryTerms')}
                />
              </div>
            </div>
          </div>
        )}

        {/* Step 3: Review */}
        {step === 3 && (
          <div className="wizard-step-content">
            <h3 className="step-title">Step 4: Review & Publish</h3>
            <div className="review-grid">
              <div className="review-card">
                <h4>Material Information</h4>
                <div className="review-row">
                  <span>Name</span>
                  <strong>{form.name}</strong>
                </div>
                <div className="review-row">
                  <span>Category</span>
                  <strong>{form.category}</strong>
                </div>
                <div className="review-row">
                  <span>Type</span>
                  <strong>{form.materialType || '—'}</strong>
                </div>
                <div className="review-row">
                  <span>Grade</span>
                  <strong>{form.grade || '—'}</strong>
                </div>
              </div>
              <div className="review-card">
                <h4>Stock Details</h4>
                <div className="review-row">
                  <span>Quantity</span>
                  <strong>
                    {form.quantity} {form.unit}
                  </strong>
                </div>
                <div className="review-row">
                  <span>Location</span>
                  <strong>{form.location}</strong>
                </div>
                <div className="review-row">
                  <span>Images</span>
                  <strong>{form.images.length} photo{form.images.length !== 1 ? 's' : ''}</strong>
                </div>
              </div>
              <div className="review-card">
                <h4>Auction Details</h4>
                <div className="review-row">
                  <span>Starting Price</span>
                  <strong>
                    ₹{parseFloat(form.startingPrice || 0).toLocaleString()}/{form.unit}
                  </strong>
                </div>
                <div className="review-row">
                  <span>Min. Bid Increment</span>
                  <strong>₹{form.minBidIncrement}</strong>
                </div>
                <div className="review-row">
                  <span>Start Time</span>
                  <strong>{form.auctionStartDate ? new Date(form.auctionStartDate).toLocaleString() : '—'}</strong>
                </div>
                <div className="review-row">
                  <span>End Time</span>
                  <strong>{form.auctionEndDate ? new Date(form.auctionEndDate).toLocaleString() : '—'}</strong>
                </div>
                <div className="review-row confidential-row">
                  <span>Min. Acceptable Price</span>
                  <strong>🔒 Confidential</strong>
                </div>
              </div>
            </div>

            {previewUrls.length > 0 && (
              <div className="review-images">
                <h4>Material Images ({previewUrls.length})</h4>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {previewUrls.map((url, i) => (
                    <img
                      key={i}
                      src={url}
                      style={{
                        width: 80,
                        height: 64,
                        objectFit: 'cover',
                        borderRadius: 'var(--radius-md)',
                        border: '1px solid var(--border-light)',
                      }}
                      alt=""
                    />
                  ))}
                </div>
              </div>
            )}

            <div className="terms-check">
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={form.agreedToTerms}
                  onChange={set('agreedToTerms')}
                  style={{ marginTop: 4, flexShrink: 0 }}
                />
                <span style={{ fontSize: '0.875rem' }}>
                  I agree to ScrapBid's auction terms and confirm that all material details provided are accurate. I understand that once bidding begins, auction-critical details cannot be changed without cancelling the auction.
                </span>
              </label>
              {errors.agreedToTerms && <div className="form-error">{errors.agreedToTerms}</div>}
            </div>
          </div>
        )}

        {/* Navigation */}
        <div className="wizard-nav">
          {step > 0 && (
            <button className="btn btn-ghost" onClick={() => setStep((s) => s - 1)}>
              ← Previous Step
            </button>
          )}
          <div style={{ marginLeft: 'auto' }}>
            {step < 3 ? (
              <button className="btn btn-primary" onClick={handleNext}>
                Next Step →
              </button>
            ) : (
              <button className="btn btn-primary" onClick={handleSubmit} disabled={loading}>
                {loading ? (
                  <>
                    <div className="spinner" /> Publishing...
                  </>
                ) : (
                  '🚀 Publish Listing'
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
