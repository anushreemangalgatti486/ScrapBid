const User = require('../models/User')

exports.seedAdmin = async () => {
  try {
    const adminEmail    = (process.env.ADMIN_EMAIL || 'admin@scrapbid.in').trim().toLowerCase()
    const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@123456'
    const adminName     = process.env.ADMIN_NAME || 'ScrapBid Admin'

    const existingAdmins = await User.find({
      $or: [
        { role: 'admin' },
        { email: adminEmail },
        { email: 'admin@scrapbazaar.in' },
        { email: 'admin@scrapbid.in' }
      ]
    })

    if (existingAdmins.length > 0) {
      for (const admin of existingAdmins) {
        admin.name = adminName
        admin.email = adminEmail
        admin.role = 'admin'
        admin.password = adminPassword
        admin.verificationStatus = 'approved'
        admin.isActive = true
        await admin.save()
      }
      console.log(`✅ Admin account synchronized: ${adminEmail}`)
      return
    }

    await User.create({
      name:               adminName,
      email:              adminEmail,
      password:           adminPassword,
      role:               'admin',
      verificationStatus: 'approved',
      isActive:           true,
    })
    console.log(`✅ Admin account created: ${adminEmail}`)
  } catch (err) {
    console.error('Admin seed error:', err.message)
  }
}
