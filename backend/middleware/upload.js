const multer = require('multer')
const path   = require('path')
const fs     = require('fs')
const { Readable } = require('stream')

// Ensure uploads dir exists
const uploadDir = path.join(__dirname, '..', 'uploads')
if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true })

// ─── Local disk storage (always available, used as fallback) ─────────────────
const localDiskStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadDir),
  filename:    (req, file, cb) => {
    const safe = file.originalname.replace(/[^a-zA-Z0-9.]/g, '_')
    cb(null, `${Date.now()}-${safe}`)
  },
})

// ─── Cloudinary storage (only if credentials are set) ────────────────────────
const CLOUDINARY_FOLDER = 'scrapbid/materials'
const CLOUDINARY_UPLOAD_OPTIONS = {
  folder: CLOUDINARY_FOLDER,
  resource_type: 'image',
  allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
  transformation: [{ width: 1200, height: 900, crop: 'limit', quality: 'auto' }],
}
const CLOUDINARY_QR_OPTIONS = {
  folder: 'scrapbid/qr-codes',
  resource_type: 'image',
  allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
  transformation: [{ width: 800, height: 800, crop: 'limit', quality: 'auto:best' }],
}
const CLOUDINARY_QUALITY_OPTIONS = {
  folder: 'scrapbid/quality',
  resource_type: 'image',
  allowed_formats: ['jpg', 'jpeg', 'png', 'webp'],
  transformation: [{ width: 1200, height: 1200, crop: 'limit', quality: 'auto:good' }],
}

const cleanEnv = (val) => {
  if (typeof val !== 'string') return ''
  return val.trim().replace(/^(['"])(.*)\1$/, '$2').trim()
}

const isPlaceholder = (val, placeholders) => !val || placeholders.includes(val.toLowerCase())

let cloudinaryConfigured = false
let cloudinaryInstance   = null

const CLOUDINARY_CLOUD_NAME = cleanEnv(process.env.CLOUDINARY_CLOUD_NAME)
const CLOUDINARY_API_KEY    = cleanEnv(process.env.CLOUDINARY_API_KEY)
const CLOUDINARY_API_SECRET = cleanEnv(process.env.CLOUDINARY_API_SECRET)
const CLOUDINARY_URL        = cleanEnv(process.env.CLOUDINARY_URL)

const hasSplitCreds =
  !isPlaceholder(CLOUDINARY_CLOUD_NAME, ['your_cloud_name', 'your_cloudinary_cloud_name']) &&
  !isPlaceholder(CLOUDINARY_API_KEY, ['your_api_key', 'your_cloudinary_api_key']) &&
  !isPlaceholder(CLOUDINARY_API_SECRET, ['your_api_secret', 'your_cloudinary_api_secret'])

const hasCloudinaryUrl = CLOUDINARY_URL.startsWith('cloudinary://')

if (hasSplitCreds || hasCloudinaryUrl) {
  try {
    const cloudinary = require('cloudinary').v2
    if (hasSplitCreds) {
      cloudinary.config({
        cloud_name: CLOUDINARY_CLOUD_NAME,
        api_key: CLOUDINARY_API_KEY,
        api_secret: CLOUDINARY_API_SECRET,
        secure: true,
      })
    } else {
      cloudinary.config({ secure: true })
    }

    cloudinaryConfigured = true
    cloudinaryInstance   = cloudinary
    console.log('✅ Cloudinary v2 configured (secure HTTPS)')
  } catch (e) {
    console.log('⚠️  Cloudinary setup failed, using local storage:', e.message)
  }
} else {
  const level = process.env.NODE_ENV === 'production' ? '⚠️ ' : 'ℹ️ '
  console.log(`${level} Cloudinary not configured (set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, CLOUDINARY_API_SECRET) — using local file storage for uploads`)
}

// Extract Cloudinary public_id from a file object, URL, or raw public_id
const extractCloudinaryPublicId = (fileOrUrl) => {
  if (!fileOrUrl) return null
  if (typeof fileOrUrl === 'object') {
    return fileOrUrl.public_id || fileOrUrl.filename || extractCloudinaryPublicId(fileOrUrl.secure_url || fileOrUrl.path)
  }
  const value = String(fileOrUrl).trim()
  if (!value) return null
  if (!/^https?:\/\//i.test(value)) return value

  const uploadMarker = '/upload/'
  const markerIndex = value.indexOf(uploadMarker)
  if (markerIndex === -1) return null

  let assetPath = value.slice(markerIndex + uploadMarker.length).split('?')[0]
  assetPath = assetPath.replace(/^v\d+\//, '')
  const extIndex = assetPath.lastIndexOf('.')
  return extIndex > 0 ? assetPath.slice(0, extIndex) : assetPath
}

const deleteFromCloudinary = async (fileOrUrl) => {
  if (!cloudinaryConfigured || !cloudinaryInstance) return null
  const publicId = extractCloudinaryPublicId(fileOrUrl)
  if (!publicId) return null
  return cloudinaryInstance.uploader.destroy(publicId, { resource_type: 'image' })
}

const uploadBufferToCloudinary = (buffer, options = CLOUDINARY_UPLOAD_OPTIONS) => new Promise((resolve, reject) => {
  const uploadStream = cloudinaryInstance.uploader.upload_stream(
    options,
    (error, result) => {
      if (error) return reject(error)
      if (!result || !result.secure_url) {
        return reject(new Error('Cloudinary upload failed: missing secure_url'))
      }
      resolve(result)
    }
  )

  const readable = Readable.from(buffer)
  readable.on('error', reject)
  uploadStream.on('error', reject)
  readable.pipe(uploadStream)
})

const isAllowedImageFile = (file) => {
  const ext = path.extname(file.originalname || '').toLowerCase()
  const mime = String(file.mimetype || '').toLowerCase()
  const validMime = /^image\/(jpeg|jpg|png|webp)$/.test(mime)
  const validExt = /^\.(jpeg|jpg|png|webp)$/.test(ext)
  if (validMime && (validExt || !ext)) return true
  if (validExt && mime === 'application/octet-stream') return true
  return false
}

// ─── Exported middleware ──────────────────────────────────────────────────────

const materialImageOptions = {
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (req, file, cb) => {
    if (isAllowedImageFile(file)) cb(null, true)
    else cb(new Error('Only JPG, PNG, and WEBP image files are allowed'))
  },
}

const materialMemoryUpload = multer({
  storage: multer.memoryStorage(),
  ...materialImageOptions,
}).array('images', 6)

const materialDiskUpload = multer({
  storage: localDiskStorage,
  ...materialImageOptions,
}).array('images', 6)

exports.uploadMaterialImages = (req, res, next) => {
  if (!cloudinaryConfigured) {
    return materialDiskUpload(req, res, next)
  }

  materialMemoryUpload(req, res, async (err) => {
    if (err) return next(err)
    if (!req.files || req.files.length === 0) return next()

    const settled = await Promise.allSettled(
      req.files.map((file) => uploadBufferToCloudinary(file.buffer))
    )

    const uploadedPublicIds = []
    let firstError = null

    settled.forEach((outcome, idx) => {
      const file = req.files[idx]
      delete file.buffer

      if (outcome.status === 'fulfilled') {
        const result = outcome.value
        file.secure_url = result.secure_url
        file.path       = result.secure_url
        file.filename   = result.public_id
        file.public_id  = result.public_id
        file.size       = result.bytes || file.size
        uploadedPublicIds.push(result.public_id)
      } else if (!firstError) {
        firstError = outcome.reason instanceof Error
          ? outcome.reason
          : new Error(outcome.reason?.message || 'Cloudinary upload failed')
      }
    })

    if (firstError) {
      if (uploadedPublicIds.length > 0) {
        await Promise.allSettled(uploadedPublicIds.map((id) => deleteFromCloudinary(id)))
      }
      return next(firstError)
    }

    return next()
  })
}

exports.uploadDocument = multer({
  storage: localDiskStorage,   // documents always stored locally
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    const allowed = /jpeg|jpg|png|pdf/
    const ok = allowed.test(path.extname(file.originalname).toLowerCase())
    if (ok) cb(null, true)
    else    cb(new Error('Only images and PDFs are allowed'))
  },
}).single('document')

exports.uploadEvidence = multer({
  storage: localDiskStorage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (req, file, cb) => {
    const allowed = /jpeg|jpg|png|webp|pdf/i
    const ext = path.extname(file.originalname).toLowerCase()
    const mime = file.mimetype.toLowerCase()
    const isAllowedExt = allowed.test(ext)
    const isAllowedMime = /image\/(jpeg|jpg|png|webp)|application\/pdf/.test(mime)
    if (isAllowedExt && isAllowedMime) {
      cb(null, true)
    } else {
      cb(new Error('Invalid file type. Only JPG, PNG, WEBP, and PDF files are allowed as evidence.'))
    }
  },
}).single('evidence')

const qrImageOptions = {
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (req, file, cb) => {
    if (isAllowedImageFile(file)) {
      cb(null, true)
    } else {
      cb(new Error('Only JPG, PNG and WEBP image files are allowed for QR Code.'))
    }
  },
}

const qrFields = [{ name: 'qrCode', maxCount: 1 }, { name: 'image', maxCount: 1 }, { name: 'evidence', maxCount: 1 }]

const qrMemoryUpload = multer({
  storage: multer.memoryStorage(),
  ...qrImageOptions,
}).fields(qrFields)

const qrDiskUpload = multer({
  storage: localDiskStorage,
  ...qrImageOptions,
}).fields(qrFields)

exports.uploadQrCode = (req, res, next) => {
  if (!cloudinaryConfigured) {
    return qrDiskUpload(req, res, next)
  }

  qrMemoryUpload(req, res, async (err) => {
    if (err) return next(err)

    const allFiles = [
      ...(req.files?.qrCode || []),
      ...(req.files?.image || []),
      ...(req.files?.evidence || []),
    ]
    if (allFiles.length === 0) return next()

    const settled = await Promise.allSettled(
      allFiles.map((file) => uploadBufferToCloudinary(file.buffer, CLOUDINARY_QR_OPTIONS))
    )

    const uploadedPublicIds = []
    let firstError = null

    settled.forEach((outcome, idx) => {
      const file = allFiles[idx]
      delete file.buffer

      if (outcome.status === 'fulfilled') {
        const result = outcome.value
        file.secure_url = result.secure_url
        file.path       = result.secure_url
        file.filename   = result.public_id
        file.public_id  = result.public_id
        file.size       = result.bytes || file.size
        uploadedPublicIds.push(result.public_id)
      } else if (!firstError) {
        firstError = outcome.reason instanceof Error
          ? outcome.reason
          : new Error(outcome.reason?.message || 'Cloudinary QR upload failed')
      }
    })

    if (firstError) {
      if (uploadedPublicIds.length > 0) {
        await Promise.allSettled(uploadedPublicIds.map((id) => deleteFromCloudinary(id)))
      }
      return next(firstError)
    }

    return next()
  })
}

const qualityFields = [
  { name: 'actualImage', maxCount: 1 },
  { name: 'image', maxCount: 1 },
  { name: 'images', maxCount: 5 },
  { name: 'additionalImages', maxCount: 5 },
]

const qualityImageOptions = {
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB per photo
  fileFilter: (req, file, cb) => {
    if (isAllowedImageFile(file)) {
      cb(null, true)
    } else {
      cb(new Error('Only JPG, PNG, and WEBP image files (max 5MB) are allowed for quality verification.'))
    }
  },
}

const qualityMemoryUpload = multer({
  storage: multer.memoryStorage(),
  ...qualityImageOptions,
}).fields(qualityFields)

const qualityDiskUpload = multer({
  storage: localDiskStorage,
  ...qualityImageOptions,
}).fields(qualityFields)

exports.uploadQualityImages = (req, res, next) => {
  if (!cloudinaryConfigured) {
    return qualityDiskUpload(req, res, next)
  }

  qualityMemoryUpload(req, res, async (err) => {
    if (err) return next(err)

    const allFiles = [
      ...(req.files?.actualImage || []),
      ...(req.files?.image || []),
      ...(req.files?.images || []),
      ...(req.files?.additionalImages || []),
    ]
    if (allFiles.length === 0) return next()

    const settled = await Promise.allSettled(
      allFiles.map((file) => uploadBufferToCloudinary(file.buffer, CLOUDINARY_QUALITY_OPTIONS))
    )

    const uploadedPublicIds = []
    let firstError = null

    settled.forEach((outcome, idx) => {
      const file = allFiles[idx]
      delete file.buffer

      if (outcome.status === 'fulfilled') {
        const result = outcome.value
        file.secure_url = result.secure_url
        file.path       = result.secure_url
        file.filename   = result.public_id
        file.public_id  = result.public_id
        file.size       = result.bytes || file.size
        uploadedPublicIds.push(result.public_id)
      } else if (!firstError) {
        firstError = outcome.reason instanceof Error
          ? outcome.reason
          : new Error(outcome.reason?.message || 'Cloudinary quality upload failed')
      }
    })

    if (firstError) {
      if (uploadedPublicIds.length > 0) {
        await Promise.allSettled(uploadedPublicIds.map((id) => deleteFromCloudinary(id)))
      }
      return next(firstError)
    }

    return next()
  })
}

// Helper: extract the public URL from an uploaded file object
exports.getFileUrl = (file) => {
  if (!file) return null
  if (file.secure_url) {
    return String(file.secure_url).replace(/^http:\/\/res\.cloudinary\.com\//i, 'https://res.cloudinary.com/')
  }
  if (file.filename) return `/uploads/${file.filename}`
  return file.path
}

exports.cloudinary                = cloudinaryInstance
exports.cloudinaryConfigured      = cloudinaryConfigured
exports.deleteFromCloudinary      = deleteFromCloudinary
exports.extractCloudinaryPublicId = extractCloudinaryPublicId
