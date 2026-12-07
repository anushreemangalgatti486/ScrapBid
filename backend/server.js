require('dotenv').config({ path: require('path').join(__dirname, '.env') })
require('dotenv').config()
const http      = require('http')
const express   = require('express')
const cors      = require('cors')
const helmet    = require('helmet')
const rateLimit = require('express-rate-limit')
const mongoose  = require('mongoose')
const path      = require('path')
const cron      = require('node-cron')
const { initSocket }       = require('./utils/socket')
const { validateJwtSecret } = require('./utils/jwt')

const authRoutes         = require('./routes/auth')
const materialRoutes     = require('./routes/materials')
const bidRoutes          = require('./routes/bids')
const auctionRoutes      = require('./routes/auctions')
const transactionRoutes  = require('./routes/transactions')
const paymentRoutes      = require('./routes/payments')
const notificationRoutes = require('./routes/notifications')
const businessRoutes     = require('./routes/business')
const adminRoutes        = require('./routes/admin')
const buyerRoutes        = require('./routes/buyer')
const sellerRoutes       = require('./routes/seller')

const { closeExpiredAuctions } = require('./utils/auctionJobs')
const { seedAdmin }            = require('./utils/seedAdmin')

const app        = express()
const httpServer = http.createServer(app)
const HOST       = '0.0.0.0'
const PORT       = Number(process.env.PORT) || 5002

// Validate JWT secret before anything else starts
validateJwtSecret()

// Initialise Socket.io (with auth — see utils/socket.js)
initSocket(httpServer)

/* ─── CORS allowlist ─── */
const buildAllowedOrigins = () => {
  const origins = new Set()

  // Always allow the configured frontend URL
  const frontendUrl = process.env.FRONTEND_URL
  if (frontendUrl) {
    frontendUrl.split(',').map(o => o.trim()).filter(Boolean).forEach(o => origins.add(o))
  }

  // Any additional origins from EXTRA_ORIGINS (comma-separated)
  const extra = process.env.EXTRA_ORIGINS
  if (extra) {
    extra.split(',').map(o => o.trim()).filter(Boolean).forEach(o => origins.add(o))
  }

  // In development always allow localhost variants
  if (process.env.NODE_ENV !== 'production') {
    origins.add('http://localhost:5173')
    origins.add('http://localhost:5174')
    origins.add('http://localhost:5175')
    origins.add('http://localhost:3000')
  }

  return [...origins]
}

const allowedOrigins = buildAllowedOrigins()

/* ─── Middleware ─── */
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }))
app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, curl, Postman in dev)
    if (!origin) return callback(null, true)
    if (allowedOrigins.includes(origin)) return callback(null, true)
    callback(new Error(`CORS: origin '${origin}' is not allowed`))
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}))
app.use(express.json({ limit: '10mb' }))
app.use(express.urlencoded({ extended: true, limit: '10mb' }))

// Global rate limit — 300 requests per 15 minutes per IP
app.use(rateLimit({ windowMs: 15 * 60 * 1000, max: 300, standardHeaders: true, legacyHeaders: false }))

// Stricter rate limit on auth routes
// Dev: 100 req / 15 min  |  Production: 20 req / 15 min
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'production' ? 20 : 100,
  message: { message: 'Too many authentication attempts. Please try again later.' },
  standardHeaders: true,
  legacyHeaders: false,
})

app.use('/uploads', express.static(path.join(__dirname, 'uploads')))

/* ─── Routes ─── */
app.use('/api/auth',          authLimiter, authRoutes)
app.use('/api/materials',     materialRoutes)
app.use('/api/bids',          bidRoutes)
app.use('/api/auctions',      auctionRoutes)
app.use('/api/transactions',  transactionRoutes)
app.use('/api/payments',      paymentRoutes)
app.use('/api/notifications', notificationRoutes)
app.use('/api/business',      businessRoutes)
app.use('/api/admin',         adminRoutes)
app.use('/api/buyer',         buyerRoutes)
app.use('/api/seller',        sellerRoutes)

app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    timestamp: new Date().toISOString()
  })
})

app.use((req, res) => res.status(404).json({ message: 'Route not found' }))
app.use((err, req, res, next) => {
  console.error(err.stack)
  res.status(err.status || 500).json({ message: err.message || 'Internal server error' })
})

/* ─── Database connection ─── */
let dbEventsRegistered = false

function registerDbEventHandlers() {
  if (dbEventsRegistered) return
  dbEventsRegistered = true

  mongoose.connection.on('error', (err) => {
    console.error('❌ MongoDB connection error:', err.message)
  })
  mongoose.connection.on('disconnected', () => {
    console.warn('⚠️  MongoDB disconnected')
  })
}

async function connectDB() {
  registerDbEventHandlers()
  const uri = (process.env.MONGODB_URI || '').trim()

  if (!uri && process.env.NODE_ENV === 'production') {
    console.error('❌ MongoDB connection failed: MONGODB_URI environment variable is not set')
    return false
  }

  const isLocal = !uri || uri.includes('localhost') || uri.includes('127.0.0.1')

  if (isLocal) {
    // Check if local MongoDB is running (development fallback)
    try {
      const connStr = uri || 'mongodb://127.0.0.1:27017/scrapbid'
      await mongoose.connect(connStr, {
        serverSelectionTimeoutMS: 5000,
      })
      console.log('✅ Connected to local MongoDB')
      return true
    } catch (err) {
      // Fallback try with 127.0.0.1 if localhost failed
      try {
        await mongoose.connect('mongodb://127.0.0.1:27017/scrapbid', {
          serverSelectionTimeoutMS: 5000,
        })
        console.log('✅ Connected to local MongoDB (127.0.0.1)')
        return true
      } catch (err2) {
        console.log('Local MongoDB error:', err.message, err2.message)
      }
      console.log('\n' + '='.repeat(60))
      console.log('  ❌  NO DATABASE CONNECTED')
      console.log('='.repeat(60))
      console.log('\n  MongoDB is not running locally.')
      console.log('\n  QUICK FIX — Use MongoDB Atlas (free, takes 2 min):')
      console.log('\n  1. Go to https://www.mongodb.com/atlas/database')
      console.log('  2. Sign up free → Create a free M0 cluster')
      console.log('  3. Click "Connect" → "Drivers" → copy the URI')
      console.log('  4. Edit backend/.env and set:')
      console.log('     MONGODB_URI=mongodb+srv://<user>:<pass>@cluster.mongodb.net/scrapbid')
      console.log('  5. Restart the backend')
      console.log('\n  OR install MongoDB locally:')
      console.log('  https://www.mongodb.com/try/download/community')
      console.log('\n' + '='.repeat(60) + '\n')
      return false
    }
  }

  // Atlas or custom URI provided via MONGODB_URI
  try {
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 })
    console.log('✅ MongoDB Atlas connected')
    return true
  } catch (err) {
    console.error('❌ MongoDB connection failed:', err.message)
    return false
  }
}

async function initDatabaseAndJobs() {
  try {
    const dbOk = await connectDB()
    if (!dbOk) {
      console.error('⚠️  Server is listening, but MongoDB is NOT connected — DB-backed routes will fail until connection succeeds.')
      return
    }

    await seedAdmin()
    cron.schedule('* * * * *', async () => {
      try { await closeExpiredAuctions() }
      catch (e) { console.error('Cron error:', e.message) }
    })
    console.log('\n✅ Database ready')
    console.log(`   Admin → ${process.env.ADMIN_EMAIL || 'admin@scrapbid.in'}`)
  } catch (err) {
    console.error('❌ Database/startup initialization error:', err.message)
  }
}

function main() {
  httpServer.on('error', (err) => {
    console.error('❌ HTTP server error:', err.message)
    process.exitCode = 1
  })

  // Open the HTTP + Socket.IO port immediately so platform port scanners (e.g. Render) succeed
  httpServer.listen(PORT, HOST, () => {
    console.log(`\n🚀 ScrapBid API  →  http://${HOST}:${PORT}`)
    console.log(`   Health: http://${HOST}:${PORT}/api/health`)
    console.log('   Connecting to MongoDB...\n')
  })

  // Connect to MongoDB Atlas and start background jobs without blocking port binding
  void initDatabaseAndJobs()
}

main()
