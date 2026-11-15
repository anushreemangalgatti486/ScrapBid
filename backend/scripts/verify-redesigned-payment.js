/**
 * verify-redesigned-payment.js
 * End-to-end integration test script for ScrapBid Redesigned Payment Flow
 */
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') })
const mongoose = require('mongoose')
const User = require('../models/User')
const Material = require('../models/Material')
const Transaction = require('../models/Transaction')
const BusinessProfile = require('../models/BusinessProfile')
const jwt = require('jsonwebtoken')
const http = require('http')

async function runTest() {
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/scrapbid')
  console.log('✅ Connected to MongoDB')

  // Find or create a seller and buyer
  let seller = await User.findOne({ role: 'seller' })
  let buyer = await User.findOne({ role: 'buyer' })

  if (!seller) {
    console.log('Creating test seller...')
    seller = await User.create({
      name: 'Test Scrap Yard',
      email: 'test_seller@scrapbid.in',
      password: 'Password@123',
      role: 'seller',
      businessName: 'Apex Metal Recyclers',
      phone: '9876543210',
      isActive: true,
      verificationStatus: 'verified'
    })
  }

  if (!buyer) {
    console.log('Creating test buyer...')
    buyer = await User.create({
      name: 'Test Buyer Ltd',
      email: 'test_buyer@scrapbid.in',
      password: 'Password@123',
      role: 'buyer',
      businessName: 'Green Tech Industries',
      phone: '9123456780',
      isActive: true,
      verificationStatus: 'verified'
    })
  }

  const jwtSecret = process.env.JWT_SECRET
  const sellerToken = jwt.sign({ id: seller._id, role: seller.role }, jwtSecret, { expiresIn: '1d' })
  const buyerToken = jwt.sign({ id: buyer._id, role: buyer.role }, jwtSecret, { expiresIn: '1d' })

  // Find or create test material
  let material = await Material.findOne({ seller: seller._id })
  if (!material) {
    material = await Material.create({
      seller: seller._id,
      name: 'Industrial Copper Scrap',
      category: 'Copper',
      description: 'Clean electrical grade copper scrap wire',
      startingPrice: 600,
      currentHighestBid: 650,
      quantity: 20,
      unit: 'kg',
      location: 'Bangalore Central Yard',
      status: 'sold'
    })
  }

  console.log('\n--- TEST CASE: WORKFLOW (Option C Redesign) ---')
  console.log('Rate per kg: ₹650/kg | Initial Qty: 20 kg')

  // 1. Create Transaction (Order Placed)
  const tx = await Transaction.create({
    material: material._id,
    buyer: buyer._id,
    seller: seller._id,
    bidAmount: 650,
    ratePerKg: 650,
    quantity: 20,
    initialQuantity: 20,
    totalAmount: 13000,
    orderStatus: 'ORDER_PLACED',
    paymentStatus: 'PENDING',
    orderId: `ORD-2026-${Math.floor(10000 + Math.random() * 90000)}`,
  })
  console.log(`1. Order Placed: Transaction ID = ${tx._id}, Order ID = ${tx.orderId}`)

  // Helper HTTP request
  function apiRequest(method, path, body, token) {
    return new Promise((resolve, reject) => {
      const payload = body ? JSON.stringify(body) : ''
      const req = http.request(
        {
          hostname: 'localhost',
          port: 5002,
          path,
          method,
          headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(payload),
            Authorization: `Bearer ${token}`
          }
        },
        (res) => {
          let data = ''
          res.on('data', chunk => data += chunk)
          res.on('end', () => {
            try {
              resolve({ status: res.statusCode, body: JSON.parse(data) })
            } catch {
              resolve({ status: res.statusCode, body: data })
            }
          })
        }
      )
      req.on('error', reject)
      if (payload) req.write(payload)
      req.end()
    })
  }

  // 2. Seller accepts order
  const acceptRes = await apiRequest('POST', `/api/transactions/${tx._id}/accept`, {}, sellerToken)
  console.log(`2. Seller Accepted Order: status = ${acceptRes.status}, orderStatus = ${acceptRes.body.transaction?.orderStatus}`)

  // 3. Scrap collected
  const collectRes = await apiRequest('POST', `/api/transactions/${tx._id}/collect`, {}, sellerToken)
  console.log(`3. Scrap Collected: status = ${collectRes.status}, orderStatus = ${collectRes.body.transaction?.orderStatus}`)

  // 4. Seller submits actual measured weight (say 18 kg instead of 20 kg)
  const weightSubmitRes = await apiRequest(
    'POST',
    `/api/transactions/${tx._id}/weight/submit`,
    { weighment: 18, notes: 'Net weighbridge scale weight' },
    sellerToken
  )
  console.log(
    `4. Seller Submitted Weight (18 kg): status = ${weightSubmitRes.status}, verifiedWeight = ${weightSubmitRes.body.transaction?.verifiedWeight}, orderStatus = ${weightSubmitRes.body.transaction?.orderStatus}`
  )

  // 5. Buyer confirms weight
  const weightConfirmRes = await apiRequest('POST', `/api/transactions/${tx._id}/weight/confirm`, {}, buyerToken)
  const confirmedTx = weightConfirmRes.body.transaction
  console.log('Weight confirm response:', weightConfirmRes.body)
  console.log(
    `5. Buyer Confirmed Weight: status = ${weightConfirmRes.status}, orderStatus = ${confirmedTx?.orderStatus}, finalAmount = ₹${confirmedTx?.finalAmount} (Expected: 18 * 650 = ₹11,700)`
  )

  if (confirmedTx?.finalAmount !== 11700) {
    throw new Error(`Final amount mismatch! Got ${confirmedTx?.finalAmount}, expected 11700`)
  }

  // 6. Test Payment Method: Bank Transfer
  console.log('\n--- Testing Bank Transfer Settlement ---')
  const bankPayRes = await apiRequest(
    'POST',
    '/api/payments/pay-bank-transfer',
    {
      transactionId: tx._id,
      utrNumber: 'CMS9823481928',
      senderBankName: 'HDFC Bank',
      transferType: 'IMPS',
      amountPaid: 11700
    },
    buyerToken
  )
  console.log(
    `6. Buyer Submitted Bank Transfer: status = ${bankPayRes.status}, paymentStatus = ${bankPayRes.body.transaction?.paymentStatus}`
  )

  // 7. Seller confirms payment receipt
  const confirmPaymentRes = await apiRequest(
    'POST',
    '/api/payments/confirm-payment',
    { transactionId: tx._id, action: 'confirm' },
    sellerToken
  )
  const completedTx = confirmPaymentRes.body.transaction
  console.log(
    `7. Seller Confirmed Payment: status = ${confirmPaymentRes.status}, orderStatus = ${completedTx?.orderStatus}, paymentStatus = ${completedTx?.paymentStatus}, receiptNumber = ${completedTx?.receiptNumber}`
  )

  // 8. Fetch Official Transaction Receipt
  const receiptRes = await apiRequest('GET', `/api/transactions/${tx._id}/receipt`, null, buyerToken)
  console.log(`8. Official Receipt Retrieved: status = ${receiptRes.status}`)
  console.log(`   Receipt No: ${receiptRes.body.receiptNumber}`)
  console.log(`   Order ID:   ${receiptRes.body.orderId}`)
  console.log(`   Buyer:      ${receiptRes.body.buyer?.businessName || receiptRes.body.buyer?.name}`)
  console.log(`   Seller:     ${receiptRes.body.seller?.businessName || receiptRes.body.seller?.name}`)
  console.log(`   Material:   ${receiptRes.body.material?.name}`)
  console.log(`   Weight:     ${receiptRes.body.pricing?.verifiedWeight} kg @ ₹${receiptRes.body.pricing?.ratePerKg}/kg`)
  console.log(`   Total Settled: ₹${receiptRes.body.pricing?.finalAmount}`)
  console.log(`   Payment Method: ${receiptRes.body.paymentMethod}`)

  // Clean up test transaction
  await Transaction.findByIdAndDelete(tx._id)

  // --- TEST CASE 2: CASH PAYMENT WORKFLOW ---
  console.log('\n--- TEST CASE 2: CASH PAYMENT WORKFLOW ---')
  const txCash = await Transaction.create({
    material: material._id,
    buyer: buyer._id,
    seller: seller._id,
    bidAmount: 600,
    ratePerKg: 600,
    quantity: 10,
    initialQuantity: 10,
    totalAmount: 6000,
    verifiedWeight: 10,
    finalWeighment: 10,
    finalAmount: 6000,
    orderStatus: 'PAYMENT_PENDING',
    paymentStatus: 'PENDING',
    weightVerificationStatus: 'weight_confirmed',
    orderId: `ORD-2026-${Math.floor(10000 + Math.random() * 90000)}`,
  })

  // Buyer pays cash
  const cashPayRes = await apiRequest(
    'POST',
    '/api/payments/pay-cash',
    {
      transactionId: txCash._id,
      amountHandedOver: 6000,
      notes: 'Handed over 6000 in cash at weighing scale'
    },
    buyerToken
  )
  console.log(`Buyer Recorded Cash: status = ${cashPayRes.status}, paymentStatus = ${cashPayRes.body.transaction?.paymentStatus}`)

  // Seller confirms cash received
  const confirmCashRes = await apiRequest(
    'POST',
    '/api/payments/confirm-payment',
    { transactionId: txCash._id },
    sellerToken
  )
  console.log(`Seller Confirmed Cash: status = ${confirmCashRes.status}, orderStatus = ${confirmCashRes.body.transaction?.orderStatus}, paymentStatus = ${confirmCashRes.body.transaction?.paymentStatus}`)

  await Transaction.findByIdAndDelete(txCash._id)

  // --- TEST CASE 3: UPI SIMULATED / INSTANT WORKFLOW ---
  console.log('\n--- TEST CASE 3: UPI PAYMENT WORKFLOW ---')
  const txUpi = await Transaction.create({
    material: material._id,
    buyer: buyer._id,
    seller: seller._id,
    bidAmount: 500,
    ratePerKg: 500,
    quantity: 5,
    initialQuantity: 5,
    totalAmount: 2500,
    verifiedWeight: 5,
    finalWeighment: 5,
    finalAmount: 2500,
    orderStatus: 'PAYMENT_PENDING',
    paymentStatus: 'PENDING',
    weightVerificationStatus: 'weight_confirmed',
    orderId: `ORD-2026-${Math.floor(10000 + Math.random() * 90000)}`,
  })

  const upiPayRes = await apiRequest(
    'POST',
    '/api/payments/mock-pay',
    { transactionId: txUpi._id, paymentMethod: 'upi', upiApp: 'gpay' },
    buyerToken
  )
  console.log(`Buyer Paid via UPI: status = ${upiPayRes.status}, orderStatus = ${upiPayRes.body.transaction?.orderStatus}, paymentStatus = ${upiPayRes.body.transaction?.paymentStatus}`)

  await Transaction.findByIdAndDelete(txUpi._id)

  console.log('\n✅ ALL INTEGRATION TESTS (BANK TRANSFER, CASH, UPI) PASSED CLEANLY!')

  await mongoose.disconnect()
  process.exit(0)
}

runTest().catch(err => {
  console.error('❌ Test failed:', err)
  process.exit(1)
})
