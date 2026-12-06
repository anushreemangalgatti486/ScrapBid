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

let cloudinaryConfigured = false
let cloudinaryInstance   = null

const {
  CLOUDINARY_CLOUD_NAME,
  CLOUDINARY_API_KEY,
  CLOUDINARY_API_SECRET,
} = process.env

if (
  CLOUDINARY_CLOUD_NAME && CLOUDINARY_CLOUD_NAME !== 'your_cloud_name' &&
  CLOUDINARY_API_KEY    && CLOUDINARY_API_KEY    !== 'your_api_key' &&
  CLOUDINARY_API_SECRET && CLOUDINARY_API_SECRET !== 'your_api_secret'
) {
  try {
    const cloudinary = require('cloudinary').v2
    cloudinary.config({ cloud_name: CLOUDINARY_CLOUD_NAME, api_key: CLOUDINARY_API_KEY, api_secret: CLOUDINARY_API_SECRET })

    cloudinaryConfigured = true
    cloudinaryInstance   = cloudinary
    console.log('✅ Cloudinary configured')
  } catch (e) {
    console.log('⚠️  Cloudinary setup failed, using local storage:', e.message)
  }
} else {
  console.log('ℹ️  Cloudinary not configured — using local file storage for uploads')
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

const uploadBufferToCloudinary = (buffer) => new Promise((resolve, reject) => {
  const uploadStream = cloudinaryInstance.uploader.upload_stream(
    CLOUDINARY_UPLOAD_OPTIONS,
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

// ─── Exported middleware ──────────────────────────────────────────────────────

const materialImageOptions = {
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (req, file, cb) => {
    const allowed = /jpeg|jpg|png|webp/
    const ok = allowed.test(path.extname(file.originalname).toLowerCase()) &&
               allowed.test(String(file.mimetype || '').toLowerCase())
    if (ok) cb(null, true)
    else    cb(new Error('Only image files are allowed'))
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

exports.uploadQrCode = multer({
  storage: localDiskStorage,
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (req, file, cb) => {
    const allowed = /jpeg|jpg|png|webp/i
    const ext = path.extname(file.originalname).toLowerCase()
    const mime = file.mimetype.toLowerCase()
    if (allowed.test(ext) && /image\/(jpeg|jpg|png|webp)/.test(mime)) {
      cb(null, true)
    } else {
      cb(new Error('Only JPG, PNG and WEBP image files are allowed for QR Code.'))
    }
  },
}).fields([{ name: 'qrCode', maxCount: 1 }, { name: 'image', maxCount: 1 }, { name: 'evidence', maxCount: 1 }])

// Helper: extract the public URL from an uploaded file object
exports.getFileUrl = (file) => {
  if (!file) return null
  if (file.secure_url) return file.secure_url
  if (file.filename)   return `/uploads/${file.filename}`
  return file.path
}

exports.cloudinary                = cloudinaryInstance
exports.cloudinaryConfigured      = cloudinaryConfigured
exports.deleteFromCloudinary      = deleteFromCloudinary
exports.extractCloudinaryPublicId = extractCloudinaryPublicId
