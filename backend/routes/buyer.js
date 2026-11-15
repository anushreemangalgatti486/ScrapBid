const express  = require('express')
const router   = express.Router()
const Bid      = require('../models/Bid')
const { protect, restrictTo } = require('../middleware/auth')
const { healAndReconcileTransactions } = require('../utils/transactionReconciler')

router.use(protect, restrictTo('buyer'))

// GET /api/buyer/stats
router.get('/stats', async (req, res) => {
  try {
    const Transaction  = require('../models/Transaction')
    const [bids, allTxns] = await Promise.all([
      Bid.find({ bidder: req.user._id }).lean(),
      Transaction.find({ buyer: req.user._id }).lean(),
    ])
    await healAndReconcileTransactions(allTxns)
    const completedTxns = allTxns.filter(t => t.reconciled?.isCompleted)
    const totalBids    = bids.length
    const activeBids   = bids.filter(b => b.status === 'active').length
    const wonAuctions  = bids.filter(b => b.status === 'won').length
    const totalSpent   = completedTxns.reduce((acc, t) => acc + (t.reconciled?.totalBuyerPayable || 0), 0)

    // Monthly bid activity (last 6 months)
    const sixMonthsAgo = new Date()
    sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6)
    const recentBids = bids.filter(b => new Date(b.createdAt) >= sixMonthsAgo)
    const monthlyMap = {}
    recentBids.forEach(b => {
      const key = new Date(b.createdAt).toLocaleString('default', { month: 'short', year: '2-digit' })
      monthlyMap[key] = (monthlyMap[key] || 0) + 1
    })
    const monthlyBids = Object.entries(monthlyMap).map(([month, bids]) => ({ month, bids }))

    const wonLost = { won: wonAuctions, lost: bids.filter(b => b.status === 'lost').length }

    res.json({ totalBids, activeBids, wonAuctions, totalSpent, monthlyBids, wonLost })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// GET /api/buyer/analytics
router.get('/analytics', async (req, res) => {
  try {
    const Transaction = require('../models/Transaction')
    const Material = require('../models/Material')

    // 1. Fetch ALL bids placed by this buyer (with full material context)
    const allBids = await Bid.find({ bidder: req.user._id })
      .populate({
        path: 'material',
        select: 'name category materialType unit quantity currentHighestBid auction startingPrice',
      })
      .sort({ createdAt: -1 })
      .lean()

    // 2. Fetch all transactions for this buyer
    const txns = await Transaction.find({ buyer: req.user._id })
      .populate('material', 'name category unit quantity')
      .lean()
    await healAndReconcileTransactions(txns)

    // 3. Consolidate bids into distinct auction lots
    const lotMap = new Map()
    allBids.forEach(b => {
      const m = b.material
      if (!m) return
      const mId = m._id.toString()
      if (!lotMap.has(mId)) {
        const isWinner = (
          (m.auction?.status === 'closed' && m.auction?.winner && m.auction.winner.toString() === req.user._id.toString()) ||
          b.status === 'won'
        )
        lotMap.set(mId, {
          materialId: m._id,
          name: m.name,
          category: m.category || 'General Scrap',
          quantity: Number(m.quantity) || 1,
          unit: m.unit || 'tonnes',
          auctionStatus: m.auction?.status || 'active',
          isWinner,
          myHighestBid: Number(b.amount) || 0,
          currentHighestBid: Number(m.currentHighestBid) || Number(b.amount) || 0,
          bidsCountOnLot: 1,
          firstBidDate: b.createdAt,
          latestBidDate: b.createdAt,
        })
      } else {
        const lot = lotMap.get(mId)
        lot.bidsCountOnLot += 1
        if (Number(b.amount) > lot.myHighestBid) {
          lot.myHighestBid = Number(b.amount)
        }
      }
    })

    const uniqueLots = Array.from(lotMap.values())

    // 4. Auction Performance Metrics (EXCLUDING active auctions from win-rate calculation)
    const wonLots = uniqueLots.filter(l => l.isWinner)
    const lostLots = uniqueLots.filter(l => l.auctionStatus === 'closed' && !l.isWinner)
    const activeLots = uniqueLots.filter(l => l.auctionStatus === 'active')

    const wonCount = wonLots.length
    const lostCount = lostLots.length
    const activeCount = activeLots.length
    const totalAuctions = uniqueLots.length
    const totalBids = allBids.length

    // Exclude active auctions from win rate calculation
    const closedParticipated = wonCount + lostCount
    const winRate = closedParticipated > 0 ? Math.round((wonCount / closedParticipated) * 100) : 0
    const avgBidsPerAuction = totalAuctions > 0 ? +(totalBids / totalAuctions).toFixed(1) : 0

    // 5. Spending & Purchase Analysis (ScrapBid 10% Advance + 90% Offline Settlement)
    let totalWinningValue = 0
    let highestWinningBid = 0
    let winningBidSum = 0

    wonLots.forEach(l => {
      const lotVal = l.myHighestBid * l.quantity
      totalWinningValue += lotVal
      winningBidSum += l.myHighestBid
      if (l.myHighestBid > highestWinningBid) {
        highestWinningBid = l.myHighestBid
      }
    })

    const avgWinningBid = wonCount > 0 ? Math.round(winningBidSum / wonCount) : 0

    // Transaction values (from canonical reconciler)
    let totalAdvancePaid = 0
    let totalOfflineSettled = 0
    let totalCompletedValue = 0

    txns.forEach(t => {
      const r = t.reconciled
      if (!r) return
      totalAdvancePaid += r.buyerAdvancePaidAmount
      totalOfflineSettled += r.buyerBalancePaidAmount
      if (r.isCompleted) {
        totalCompletedValue += r.totalBuyerPayable
      }
    })

    const pendingTransactionValue = Math.max(0, totalWinningValue - totalCompletedValue)

    // 6. Time Series Data (Daily, Weekly, Monthly)
    const now = new Date()

    // Monthly (last 6 continuous calendar months)
    const months = []
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1)
      const label = d.toLocaleString('default', { month: 'short' })
      months.push({
        key: label,
        year: d.getFullYear(),
        monthIndex: d.getMonth(),
        bids: 0,
        winningValue: 0,
        advancePaid: 0,
        offlineSettled: 0,
        completedValue: 0,
      })
    }

    allBids.forEach(b => {
      const d = new Date(b.createdAt)
      const mIdx = months.findIndex(m => m.monthIndex === d.getMonth() && m.year === d.getFullYear())
      if (mIdx !== -1) {
        months[mIdx].bids += 1
      }
    })

    wonLots.forEach(l => {
      const d = new Date(l.latestBidDate)
      const mIdx = months.findIndex(m => m.monthIndex === d.getMonth() && m.year === d.getFullYear())
      if (mIdx !== -1) {
        months[mIdx].winningValue += (l.myHighestBid * l.quantity)
      }
    })

    txns.forEach(t => {
      const r = t.reconciled
      if (!r) return
      const d = new Date(t.completedAt || t.paidAt || t.createdAt)
      const mIdx = months.findIndex(m => m.monthIndex === d.getMonth() && m.year === d.getFullYear())
      if (mIdx !== -1) {
        months[mIdx].advancePaid += r.buyerAdvancePaidAmount
        months[mIdx].offlineSettled += r.buyerBalancePaidAmount
        if (r.isCompleted) {
          months[mIdx].completedValue += r.totalBuyerPayable
        }
      }
    })

    // Weekly (last 8 weeks)
    const weeklyMap = {}
    for (let i = 7; i >= 0; i--) {
      const wDate = new Date(now)
      wDate.setDate(wDate.getDate() - i * 7)
      const weekLabel = `Wk ${wDate.toLocaleDateString('default', { month: 'short', day: 'numeric' })}`
      weeklyMap[weekLabel] = { week: weekLabel, bids: 0, winningValue: 0 }
    }
    const weeklyLabels = Object.keys(weeklyMap)

    allBids.forEach(b => {
      const bDate = new Date(b.createdAt)
      const daysDiff = Math.floor((now - bDate) / (1000 * 60 * 60 * 24))
      const weekIdx = 7 - Math.floor(daysDiff / 7)
      if (weekIdx >= 0 && weekIdx < weeklyLabels.length) {
        const label = weeklyLabels[weekIdx]
        weeklyMap[label].bids += 1
      }
    })

    const weeklyData = Object.values(weeklyMap)

    // Daily (last 30 days)
    const dailyMap = {}
    for (let i = 29; i >= 0; i--) {
      const d = new Date(now)
      d.setDate(d.getDate() - i)
      const dayLabel = d.toLocaleDateString('default', { month: 'short', day: 'numeric' })
      dailyMap[dayLabel] = { date: dayLabel, bids: 0 }
    }
    const dailyLabels = Object.keys(dailyMap)

    allBids.forEach(b => {
      const bDate = new Date(b.createdAt)
      const daysDiff = Math.floor((now - bDate) / (1000 * 60 * 60 * 24))
      const dayIdx = 29 - daysDiff
      if (dayIdx >= 0 && dayIdx < dailyLabels.length) {
        const label = dailyLabels[dayIdx]
        dailyMap[label].bids += 1
      }
    })
    const dailyData = Object.values(dailyMap)

    // 7. Material Category Analysis (Standard ScrapBid Categories + Any Custom)
    const CORE_CATEGORIES = [
      'Copper',
      'Iron and Steel',
      'Aluminium',
      'Plastic',
      'Paper',
      'Electronic Waste',
    ]

    const categoryStats = {}
    CORE_CATEGORIES.forEach(cat => {
      categoryStats[cat] = {
        category: cat,
        bidsCount: 0,
        auctionsCount: 0,
        wonCount: 0,
        lostCount: 0,
        purchaseValue: 0,
      }
    })

    allBids.forEach(b => {
      const rawCat = b.material?.category || 'Other'
      // Match with core category
      let matched = CORE_CATEGORIES.find(c => rawCat.toLowerCase().includes(c.toLowerCase())) || rawCat
      if (!categoryStats[matched]) {
        categoryStats[matched] = { category: matched, bidsCount: 0, auctionsCount: 0, wonCount: 0, lostCount: 0, purchaseValue: 0 }
      }
      categoryStats[matched].bidsCount += 1
    })

    uniqueLots.forEach(l => {
      const rawCat = l.category || 'Other'
      let matched = CORE_CATEGORIES.find(c => rawCat.toLowerCase().includes(c.toLowerCase())) || rawCat
      if (!categoryStats[matched]) {
        categoryStats[matched] = { category: matched, bidsCount: 0, auctionsCount: 0, wonCount: 0, lostCount: 0, purchaseValue: 0 }
      }
      categoryStats[matched].auctionsCount += 1
      if (l.isWinner) {
        categoryStats[matched].wonCount += 1
        categoryStats[matched].purchaseValue += (l.myHighestBid * l.quantity)
      } else if (l.auctionStatus === 'closed') {
        categoryStats[matched].lostCount += 1
      }
    })

    const categoryAnalysis = Object.values(categoryStats).map(c => ({
      ...c,
      winRate: (c.wonCount + c.lostCount) > 0 ? Math.round((c.wonCount / (c.wonCount + c.lostCount)) * 100) : 0,
    }))

    // 8. Personal Bidding Insights (Data-Driven Records Only)
    // Most frequently bid category
    const sortedByBids = [...categoryAnalysis].filter(c => c.bidsCount > 0).sort((a, b) => b.bidsCount - a.bidsCount)
    const mostFrequentCategory = sortedByBids[0]?.category || 'None'
    const mostFrequentBidsCount = sortedByBids[0]?.bidsCount || 0

    // Most successful category (highest win rate with at least 1 win)
    const sortedByWinRate = [...categoryAnalysis].filter(c => c.wonCount > 0).sort((a, b) => b.winRate - a.winRate)
    const mostSuccessfulCategory = sortedByWinRate[0]?.category || 'None'
    const mostSuccessfulWinRate = sortedByWinRate[0]?.winRate || 0

    // Average bid amount across all bids
    const totalBidAmountSum = allBids.reduce((acc, b) => acc + (Number(b.amount) || 0), 0)
    const avgBidAmount = totalBids > 0 ? Math.round(totalBidAmountSum / totalBids) : 0

    // Bidding pace comparison: last 30 days vs previous 30 days
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
    const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000)

    const bidsLast30 = allBids.filter(b => new Date(b.createdAt) >= thirtyDaysAgo).length
    const bidsPrev30 = allBids.filter(b => new Date(b.createdAt) >= sixtyDaysAgo && new Date(b.createdAt) < thirtyDaysAgo).length

    let momentumPct = 0
    if (bidsPrev30 > 0) {
      momentumPct = Math.round(((bidsLast30 - bidsPrev30) / bidsPrev30) * 100)
    } else if (bidsLast30 > 0) {
      momentumPct = 100
    }

    // 9. Structured Records for CSV Export
    const exportRecords = allBids.map(b => {
      const mat = b.material || {}
      const auc = mat.auction || {}
      return {
        bidId: b._id,
        materialName: mat.name || 'Scrap Material',
        category: mat.category || 'General Scrap',
        quantity: mat.quantity || 1,
        unit: mat.unit || 'tonnes',
        myBidAmount: b.amount,
        currentHighestBid: mat.currentHighestBid || b.amount,
        status: b.status,
        auctionStatus: auc.status || 'active',
        date: b.createdAt,
      }
    })

    res.json({
      summary: {
        totalBids,
        totalAuctions,
        wonCount,
        lostCount,
        activeCount,
        winRate,
        avgBidsPerAuction,
        avgBidAmount,
        highestWinningBid,
        avgWinningBid,
        totalWinningValue,
        totalAdvancePaid,
        totalOfflineSettled,
        totalCompletedValue,
        pendingTransactionValue,
      },
      insights: {
        mostFrequentCategory,
        mostFrequentBidsCount,
        mostSuccessfulCategory,
        mostSuccessfulWinRate,
        avgBidAmount,
        highestWinningBid,
        bidsLast30,
        bidsPrev30,
        momentumPct,
      },
      timeSeries: {
        monthly: months,
        weekly: weeklyData,
        daily: dailyData,
      },
      categoryAnalysis,
      exportRecords,
    })
  } catch (err) {
    console.error('Buyer analytics error:', err)
    res.status(500).json({ message: err.message })
  }
})

module.exports = router
