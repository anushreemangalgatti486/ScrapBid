const express   = require('express')
const router    = express.Router()
const Material  = require('../models/Material')
const Bid       = require('../models/Bid')
const Transaction = require('../models/Transaction')
const { protect, restrictTo, requireVerified } = require('../middleware/auth')
const { uploadMaterialImages, getFileUrl } = require('../middleware/upload')
const { collapseSpaces, validatePositiveNumber } = require('../utils/validators')
const { healAndReconcileTransactions } = require('../utils/transactionReconciler')

router.use(protect, restrictTo('seller'))

// GET /api/seller/stats
router.get('/stats', async (req, res) => {
  try {
    const materials = await Material.find({ seller: req.user._id, isActive: true }).lean()
    const totalListings   = materials.length
    const activeAuctions  = materials.filter(m => m.auction?.status === 'active' && !m.auction?.winner).length
    const successfulSales = materials.filter(m => m.auction?.status === 'closed' || Boolean(m.auction?.winner)).length

    // All seller transactions
    const allTxns = await Transaction.find({ seller: req.user._id })
      .populate('buyer', 'name businessName email phone')
      .populate('material', 'name category quantity unit')
      .sort({ createdAt: -1 })
      .lean()

    await healAndReconcileTransactions(allTxns)

    const completedTxns = allTxns.filter(t => t.reconciled?.isCompleted)
    const totalRevenue = completedTxns.reduce((acc, t) => acc + (t.reconciled?.sellerPayout || 0), 0)
    const activeDeals = allTxns.filter(t => t.reconciled?.unifiedStatus !== 'CANCELLED')
    const totalDealValue = activeDeals.reduce((acc, t) => acc + (t.reconciled?.sellerPayout || 0), 0)
    const advanceReceived = activeDeals.reduce((acc, t) => acc + (t.reconciled?.sellerAdvanceReceivedAmount || 0), 0)
    const balanceReceivable = activeDeals.reduce((acc, t) => acc + (t.reconciled?.sellerRemainingReceivable || 0), 0)

    // Weighment pending/disputed counts
    const pendingWeighments = allTxns.filter(t => ['awaiting_weight', 'weight_submitted'].includes(t.weightVerificationStatus)).length
    const disputedWeighments = allTxns.filter(t => ['weight_disputed', 'admin_review'].includes(t.weightVerificationStatus)).length

    // Bidding activity
    const materialIds = materials.map(m => m._id)
    const allBids = await Bid.find({ material: { $in: materialIds } }).lean()
    const totalBids = allBids.length

    // Monthly sales (last 6 months)
    const monthlySalesMap = {}
    completedTxns.forEach(t => {
      const key = new Date(t.completedAt || t.paidAt || t.createdAt).toLocaleString('default', { month: 'short', year: '2-digit' })
      monthlySalesMap[key] = (monthlySalesMap[key] || 0) + (t.reconciled?.sellerPayout || 0)
    })
    const monthlySales = Object.entries(monthlySalesMap).map(([month, revenue]) => ({ month, revenue }))

    const activityMap = {}
    allBids.forEach(b => {
      const key = new Date(b.createdAt).toLocaleString('default', { month: 'short' })
      activityMap[key] = (activityMap[key] || 0) + 1
    })
    const biddingActivity = Object.entries(activityMap).map(([month, bids]) => ({ month, bids }))

    res.json({
      totalListings,
      activeAuctions,
      successfulSales,
      totalRevenue,
      totalDealValue,
      advanceReceived,
      balanceReceivable,
      pendingWeighments,
      disputedWeighments,
      totalBids,
      monthlySales,
      biddingActivity,
      recentTransactions: allTxns.slice(0, 5),
    })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// GET /api/seller/analytics
router.get('/analytics', async (req, res) => {
  try {
    const materials = await Material.find({ seller: req.user._id }).lean()
    const materialIds = materials.map(m => m._id)

    const txns = await Transaction.find({ seller: req.user._id })
      .populate('buyer', 'name email companyName businessName phone')
      .populate('material', 'name category quantity unit startingPrice images')
      .sort({ createdAt: -1 })
      .lean()
    await healAndReconcileTransactions(txns)

    const allBids = await Bid.find({ material: { $in: materialIds } })
      .populate('material', 'name category startingPrice')
      .populate('bidder', 'name companyName')
      .sort({ createdAt: -1 })
      .lean()

    // Continuous 6-month window
    const months = []
    const now = new Date()
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
      months.push(d.toLocaleString('default', { month: 'short' }))
    }

    const monthlySalesMap = {}
    const monthlyBidsMap = {}
    const monthlyLotsMap = {}
    months.forEach(m => {
      monthlySalesMap[m] = 0
      monthlyBidsMap[m] = 0
      monthlyLotsMap[m] = 0
    })

    txns.forEach(t => {
      const r = t.reconciled
      if (!r || !r.isCompleted) return
      const key = new Date(t.completedAt || t.paidAt || t.createdAt).toLocaleString('default', { month: 'short' })
      if (monthlySalesMap[key] !== undefined) {
        monthlySalesMap[key] += r.sellerPayout
        monthlyLotsMap[key] += 1
      }
    })

    allBids.forEach(b => {
      const key = new Date(b.createdAt).toLocaleString('default', { month: 'short' })
      if (monthlyBidsMap[key] !== undefined) {
        monthlyBidsMap[key] += 1
      }
    })

    const monthlySales = months.map(month => ({
      month,
      revenue: Math.round(monthlySalesMap[month]),
      lotsSold: monthlyLotsMap[month],
      bidsCount: monthlyBidsMap[month]
    }))

    // Category breakdown
    const catMap = {}
    materials.forEach(m => {
      const cat = m.category || 'Other'
      if (!catMap[cat]) catMap[cat] = { category: cat, listings: 0, bids: 0, revenue: 0, quantityKg: 0 }
      catMap[cat].listings += 1
      catMap[cat].quantityKg += (m.quantity || 0)
    })

    allBids.forEach(b => {
      const cat = b.material?.category || 'Other'
      if (!catMap[cat]) catMap[cat] = { category: cat, listings: 0, bids: 0, revenue: 0, quantityKg: 0 }
      catMap[cat].bids += 1
    })

    txns.forEach(t => {
      const cat = t.material?.category || 'Other'
      if (catMap[cat] && t.reconciled?.isCompleted) {
        catMap[cat].revenue += t.reconciled.sellerPayout
      }
    })

    const demandByCategory = Object.values(catMap)

    const completedSellerTxns = txns.filter(t => t.reconciled?.isCompleted)
    const totalRevenue = completedSellerTxns.reduce((acc, t) => acc + (t.reconciled?.sellerPayout || 0), 0)
    const totalListings = materials.length
    const activeListings = materials.filter(m => m.auctionStatus === 'active').length
    const completedListings = materials.filter(m => m.auctionStatus === 'ended' || m.isSold).length
    const totalBidsReceived = allBids.length

    const totalWeightTraded = completedSellerTxns.reduce((acc, t) => {
      return acc + (t.reconciled?.effectiveWeight || 0)
    }, 0)

    const avgSellingPrice = completedSellerTxns.length > 0
      ? Math.round(completedSellerTxns.reduce((sum, t) => sum + (t.reconciled?.ratePerKg || 0), 0) / completedSellerTxns.length)
      : 0

    const clearanceRate = totalListings > 0
      ? Math.round((completedListings / totalListings) * 100)
      : 0

    // Top performing lots
    const topLots = materials
      .map(m => {
        const matBids = allBids.filter(b => b.material?._id?.toString() === m._id?.toString())
        const highestBid = matBids.length > 0 ? Math.max(...matBids.map(b => b.bidAmount || 0)) : (m.currentBid || m.startingPrice)
        const priceLiftPercent = m.startingPrice && highestBid > m.startingPrice
          ? Math.round(((highestBid - m.startingPrice) / m.startingPrice) * 100)
          : 0
        return {
          id: m._id,
          name: m.name,
          category: m.category,
          quantity: m.quantity,
          unit: m.unit || 'kg',
          startingPrice: m.startingPrice,
          highestBid,
          priceLiftPercent,
          bidsCount: matBids.length,
          status: m.auctionStatus,
          isSold: m.isSold
        }
      })
      .sort((a, b) => b.bidsCount - a.bidsCount || b.highestBid - a.highestBid)
      .slice(0, 6)

    // Recent transactions summary
    const recentTransactions = txns.slice(0, 5).map(t => ({
      id: t._id,
      materialName: t.material?.name || 'Scrap Lot',
      category: t.material?.category || 'General',
      buyerName: t.buyer?.businessName || t.buyer?.companyName || t.buyer?.name || 'Verified Buyer',
      totalAmount: t.reconciled?.sellerPayout ?? (t.sellerPayout || t.finalAmount || t.totalAmount || 0),
      paymentStatus: t.reconciled?.paymentStatusNormalized || t.paymentStatus,
      weighmentStatus: t.reconciled?.isWeightConfirmed ? 'verified' : (t.reconciled?.isWeightSubmitted ? 'pending_buyer' : 'pending'),
      date: t.completedAt || t.paidAt || t.createdAt
    }))

    // Payment Health breakdown
    const paymentHealth = {
      advancePaidCount: txns.filter(t => t.reconciled?.isAdvancePaidVerified).length,
      fullyCompletedCount: completedSellerTxns.length,
      pendingBalanceCount: txns.filter(t => t.reconciled && !t.reconciled.isCompleted && !['CANCELLED', 'DISPUTED'].includes(t.reconciled.unifiedStatus)).length,
      disputedCount: txns.filter(t => t.reconciled?.isWeightDisputed || t.reconciled?.unifiedStatus === 'PAYMENT_FAILED').length,
    }

    res.json({
      totalListings,
      activeListings,
      completedListings,
      totalBidsReceived,
      totalRevenue,
      totalWeightTraded,
      avgSellingPrice,
      clearanceRate,
      monthlySales,
      demandByCategory,
      topLots,
      recentTransactions,
      paymentHealth
    })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// POST /api/seller/materials — create with image upload
router.post('/materials', requireVerified, uploadMaterialImages, async (req, res) => {
  try {
    const {
      name, category, materialType, grade, description, specifications,
      quantity, unit, location, stockAvailability,
      startingPrice, minBidIncrement, minAcceptablePrice,
      auctionStartDate, auctionEndDate, deliveryTerms,
    } = req.body

    const cleanName = collapseSpaces(name)
    const cleanLocation = collapseSpaces(location)
    const cleanCategory = collapseSpaces(category)
    const errors = {}
    if (!cleanName || cleanName.length < 2) errors.name = 'Material name must be at least 2 characters.'
    if (!cleanCategory) errors.category = 'Material category is required.'
    const qtyErr = validatePositiveNumber(quantity, { required: true, min: 0.01, max: 1000000, label: 'Quantity' })
    if (qtyErr) errors.quantity = qtyErr
    const priceErr = validatePositiveNumber(startingPrice, { required: true, min: 1, max: 1000000000, label: 'Starting price' })
    if (priceErr) errors.startingPrice = priceErr
    if (cleanLocation !== undefined && req.body.location !== undefined && cleanLocation.length < 2) {
      errors.location = 'Location must be at least 2 characters.'
    }
    if (Object.keys(errors).length > 0) {
      return res.status(400).json({ message: Object.values(errors)[0], errors })
    }

    const images = (req.files || []).map(f => getFileUrl(f)).filter(Boolean)
    const imagePublicIds = (req.files || []).map(f => f.public_id).filter(Boolean)

    const now = new Date()
    // Treat naive datetime strings (from datetime-local inputs) as UTC
    // by appending 'Z' if no timezone is present
    const toUTC = (s) => {
      if (!s) return null
      if (/Z$|[+-]\d{2}:\d{2}$/.test(s)) return new Date(s)
      return new Date(s + ':00Z')
    }
    const startTime = toUTC(auctionStartDate)
    const endTime   = toUTC(auctionEndDate)
    if (startTime && endTime && endTime <= startTime) {
      return res.status(400).json({ message: 'Auction end date must be after start date.' })
    }
    let auctionStatus = 'draft'
    if (startTime && endTime) {
      auctionStatus = startTime <= now ? 'active' : 'scheduled'
    }

    const material = await Material.create({
      name: cleanName, category: cleanCategory, materialType, grade, description, specifications,
      images,
      imagePublicIds,
      quantity: +quantity, unit, location, stockAvailability,
      startingPrice: +startingPrice,
      minBidIncrement: +(minBidIncrement || 100),
      minAcceptablePrice: minAcceptablePrice ? +minAcceptablePrice : undefined,
      deliveryTerms,
      auction: { startTime, endTime, status: auctionStatus },
      seller: req.user._id,
    })

    const safeObj = material.toObject()
    delete safeObj.minAcceptablePrice
    res.status(201).json({ material: safeObj })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

module.exports = router
