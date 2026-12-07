const DEFAULT_PRODUCTION_ORIGINS = [
  'https://scrap-bid-mu.vercel.app',
]

const DEV_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:5175',
  'http://localhost:3000',
]

const normalizeOrigin = (value) => (
  typeof value === 'string' ? value.trim().replace(/\/+$/, '') : ''
)

const addOriginsFromEnv = (set, rawValue) => {
  if (!rawValue) return
  rawValue
    .split(',')
    .map(normalizeOrigin)
    .filter(Boolean)
    .forEach((origin) => set.add(origin))
}

const getAllowedOrigins = () => {
  const origins = new Set(DEFAULT_PRODUCTION_ORIGINS)

  addOriginsFromEnv(origins, process.env.FRONTEND_URL)
  addOriginsFromEnv(origins, process.env.EXTRA_ORIGINS)

  if (process.env.NODE_ENV !== 'production') {
    DEV_ORIGINS.forEach((origin) => origins.add(origin))
  }

  return [...origins]
}

const isOriginAllowed = (origin) => {
  if (!origin) return true
  const normalized = normalizeOrigin(origin)
  return getAllowedOrigins().includes(normalized)
}

const corsOriginValidator = (origin, callback) => {
  if (isOriginAllowed(origin)) return callback(null, true)
  return callback(new Error(`CORS: origin '${origin}' is not allowed`))
}

module.exports = {
  normalizeOrigin,
  getAllowedOrigins,
  isOriginAllowed,
  corsOriginValidator,
}
