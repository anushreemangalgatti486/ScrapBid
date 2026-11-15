const express         = require('express')
const router          = express.Router()
const BusinessProfile = require('../models/BusinessProfile')
const User            = require('../models/User')
const AuditLog        = require('../models/AuditLog')
const { protect }     = require('../middleware/auth')
const { uploadDocument, uploadQrCode, getFileUrl } = require('../middleware/upload')
const { createNotification } = require('../utils/notifications')

const UPI_REGEX = /^[\w.\-_]{2,256}@[a-zA-Z]{2,64}$/

// POST /api/business/verify — submit verification
router.post('/verify', protect, uploadDocument, async (req, res) => {
  try {
    const { businessName, businessType, authorizedPerson, gstin, businessRegNo, address, city, state, pincode, phone } = req.body
    const newDocUrl = req.file ? getFileUrl(req.file) : null

    if (!businessName || !businessType || !authorizedPerson) {
      return res.status(400).json({ message: 'Business name, type and authorized person are required' })
    }
    if (!gstin && !businessRegNo) {
      return res.status(400).json({ message: 'GSTIN or business registration number is required' })
    }

    const profileData = {
      businessName,
      businessType,
      authorizedPerson,
      gstin,
      businessRegNo,
      address,
      city,
      state,
      pincode,
    }
    if (newDocUrl) {
      profileData.documentUrl = newDocUrl
    }

    // Upsert business profile
    const profile = await BusinessProfile.findOneAndUpdate(
      { user: req.user._id },
      profileData,
      { upsert: true, new: true, setDefaultsOnInsert: true }
    )

    // Update user
    const userUpdates = {
      verificationStatus: 'pending',
      verificationSubmitted: true,
      businessProfile: profile._id,
      businessName,
      businessType,
    }
    if (phone) userUpdates.phone = phone
    if (authorizedPerson && !req.user.name) userUpdates.name = authorizedPerson

    const updatedUser = await User.findByIdAndUpdate(req.user._id, userUpdates, { new: true }).select('-password')

    // Notify admin / user
    await createNotification(
      req.user._id,
      'verification',
      'Your business verification has been submitted and is under review by admin.',
    )

    res.json({
      message: 'Verification submitted successfully',
      profile,
      user: updatedUser.toPublic ? updatedUser.toPublic() : updatedUser,
    })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// GET /api/business/profile
router.get('/profile', protect, async (req, res) => {
  try {
    const profile = await BusinessProfile.findOne({ user: req.user._id }).lean()
    res.json({ profile })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// PUT /api/business/profile
router.put('/profile', protect, async (req, res) => {
  try {
    const { businessName, businessType, address, city, state, pincode } = req.body
    const profile = await BusinessProfile.findOneAndUpdate(
      { user: req.user._id },
      { businessName, businessType, address, city, state, pincode },
      { new: true }
    )
    if (businessName) await User.findByIdAndUpdate(req.user._id, { businessName })
    res.json({ profile })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// GET /api/business/payment-preferences
router.get('/payment-preferences', protect, async (req, res) => {
  try {
    let profile = await BusinessProfile.findOne({ user: req.user._id })
    if (!profile) {
      return res.json({
        paymentPreferences: {
          preferredMethod: 'either',
          upiId: '',
          upiQrCodeUrl: '',
          accountHolderName: req.user.businessName || req.user.name || '',
        }
      })
    }
    const prefs = profile.paymentPreferences || {
      preferredMethod: 'either',
      upiId: '',
      upiQrCodeUrl: '',
      accountHolderName: profile.businessName || req.user.name || '',
    }
    res.json({ paymentPreferences: prefs })
  } catch (err) {
    res.status(500).json({ message: err.message })
  }
})

// PUT /api/business/payment-preferences
router.put('/payment-preferences', protect, uploadQrCode, async (req, res) => {
  try {
    const { preferredMethod, upiId, accountHolderName, bankName, accountNumber, ifscCode } = req.body
    let upiQrCodeUrl = req.body.upiQrCodeUrl

    const uploadedFile = req.files?.qrCode?.[0] || req.files?.image?.[0] || req.files?.evidence?.[0] || req.file
    if (uploadedFile) {
      upiQrCodeUrl = getFileUrl(uploadedFile)
    }

    const validMethods = ['cash', 'upi', 'bank_transfer', 'either', 'all']
    const method = validMethods.includes(preferredMethod) ? preferredMethod : 'either'

    const trimmedUpiId = typeof upiId === 'string' ? upiId.trim() : ''
    if (method === 'upi' && !trimmedUpiId && !upiQrCodeUrl) {
      return res.status(400).json({ message: 'UPI ID or UPI QR Code is required for UPI Only preference' })
    }

    if (trimmedUpiId && !UPI_REGEX.test(trimmedUpiId)) {
      return res.status(400).json({ message: 'Invalid UPI ID format. Expected format: username@bank' })
    }

    let profile = await BusinessProfile.findOne({ user: req.user._id })
    if (!profile) {
      profile = new BusinessProfile({
        user: req.user._id,
        businessName: req.user.businessName || req.user.name || 'Business',
        businessType: req.user.businessType || 'Proprietorship',
        authorizedPerson: req.user.name || 'Authorized Signatory',
      })
    }

    profile.paymentPreferences = {
      preferredMethod: method,
      upiId: trimmedUpiId,
      upiQrCodeUrl: upiQrCodeUrl !== undefined ? upiQrCodeUrl : (profile.paymentPreferences?.upiQrCodeUrl || ''),
      accountHolderName: typeof accountHolderName === 'string' ? accountHolderName.trim() : (profile.paymentPreferences?.accountHolderName || req.user.businessName || ''),
      bankName: typeof bankName === 'string' ? bankName.trim() : (profile.paymentPreferences?.bankName || ''),
      accountNumber: typeof accountNumber === 'string' ? accountNumber.trim() : (profile.paymentPreferences?.accountNumber || ''),
      ifscCode: typeof ifscCode === 'string' ? ifscCode.trim().toUpperCase() : (profile.paymentPreferences?.ifscCode || ''),
      updatedAt: new Date(),
    }

    await profile.save()

    // Audit log
    await AuditLog.create({
      action: 'UPDATE_PAYMENT_PREFERENCES',
      performedBy: req.user._id,
      targetId: profile._id,
      targetType: 'BusinessProfile',
      details: `Seller updated payment preference to ${method.toUpperCase()} (UPI: ${trimmedUpiId || 'None'})`,
      ip: req.ip,
    })

    res.json({
      message: 'Payment preferences updated successfully',
      paymentPreferences: profile.paymentPreferences,
    })
  } catch (err) {
    console.error('Update payment preferences error:', err)
    res.status(500).json({ message: err.message || 'Failed to update payment preferences' })
  }
})

module.exports = router
