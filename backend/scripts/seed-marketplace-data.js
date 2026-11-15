const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '../.env') });
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const User = require('../models/User');
const BusinessProfile = require('../models/BusinessProfile');
const Material = require('../models/Material');
const Transaction = require('../models/Transaction');
const Bid = require('../models/Bid');

async function seedData() {
  const uri = process.env.MONGODB_URI || 'mongodb://localhost:27017/scrapbid';
  console.log('Connecting to MongoDB at:', uri);
  await mongoose.connect(uri);

  const hashedPassword = await bcrypt.hash('ScrapBid@123', 10);

  // 1. Existing Seller ID that owns the existing 'steel' material
  const seller1Id = new mongoose.Types.ObjectId('6b06c011d642746ca2aabaa7');
  // 2. Existing Buyer ID that owns the existing transaction
  const buyer1Id = new mongoose.Types.ObjectId('6b06de41e3a9cc9c125cb5d8');

  const usersToSeed = [
    {
      _id: seller1Id,
      name: 'Anushree Mangalgatti',
      email: 'anushree@scrapbid.in',
      password: hashedPassword,
      role: 'seller',
      businessName: 'Mangalgatti Metal Recyclers',
      businessType: 'Scrap Yard & Processing',
      phone: '+91 98765 43210',
      gstNumber: '29ABCDE1234F1Z5',
      address: 'Plot 42, Industrial Area, Hubli, Karnataka',
      verificationStatus: 'approved',
      verificationSubmitted: true,
      isActive: true,
    },
    {
      _id: buyer1Id,
      name: 'Sumitra T',
      email: 'sumitra@scrapbid.in',
      password: hashedPassword,
      role: 'buyer',
      businessName: 'Sumitra Smelters & Alloys Pvt Ltd',
      businessType: 'Foundry & Smelting',
      phone: '+91 98220 11223',
      gstNumber: '27AABCT8899K1ZQ',
      address: 'MIDC Phase II, Pune, Maharashtra',
      verificationStatus: 'approved',
      verificationSubmitted: true,
      isActive: true,
    },
    {
      _id: new mongoose.Types.ObjectId(),
      name: 'Prabhu Shahapur',
      email: 'prabhu@scrapbid.in',
      password: hashedPassword,
      role: 'buyer',
      businessName: 'Shahapur Steel Fabrication',
      businessType: 'Fabrication & Manufacturing',
      phone: '+91 94480 33445',
      gstNumber: '29XYZAB5678M1Z2',
      address: 'Sector 5, Belagavi Industrial Estate, Karnataka',
      verificationStatus: 'pending',
      verificationSubmitted: true,
      isActive: true,
    },
    {
      _id: new mongoose.Types.ObjectId(),
      name: 'Deepa Shahapur',
      email: 'deepa@scrapbid.in',
      password: hashedPassword,
      role: 'seller',
      businessName: 'Deepa Industrial Dismantlers',
      businessType: 'Industrial Demolition & Scrap',
      phone: '+91 97410 55667',
      gstNumber: '29PQRST9988L1Z9',
      address: 'Ring Road, Hubli, Karnataka',
      verificationStatus: 'approved',
      verificationSubmitted: true,
      isActive: true,
    },
    {
      _id: new mongoose.Types.ObjectId(),
      name: 'Divya Shahapur',
      email: 'divya@scrapbid.in',
      password: hashedPassword,
      role: 'seller',
      businessName: 'Green India Scrap Solutions',
      businessType: 'E-Waste & Non-Ferrous Recycling',
      phone: '+91 99001 22334',
      gstNumber: '29KLMNO3322P1Z0',
      address: 'Gokul Road, Hubli, Karnataka',
      verificationStatus: 'pending',
      verificationSubmitted: true,
      isActive: true,
    },
  ];

  console.log('Seeding / updating verified sellers and buyers...');
  for (const u of usersToSeed) {
    const existing = await User.findOne({ email: u.email });
    if (existing) {
      await User.findByIdAndUpdate(existing._id, u);
      console.log(`Updated user: ${u.name} (${u.role})`);
    } else {
      await User.create(u);
      console.log(`Created user: ${u.name} (${u.role}) [ID: ${u._id}]`);
    }

    // Ensure matching BusinessProfile exists
    await BusinessProfile.findOneAndUpdate(
      { user: u._id },
      {
        user: u._id,
        businessName: u.businessName,
        businessType: u.businessType,
        authorizedPerson: u.name,
        contactEmail: u.email,
        contactPhone: u.phone,
        address: u.address,
        gstin: u.gstNumber,
        verificationStatus: u.verificationStatus,
      },
      { upsert: true, new: true }
    );
  }

  // 2. Ensure Materials have active auctions and realistic categories
  const now = new Date();
  const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  const materialsToSeed = [
    {
      name: 'Heavy Melting Steel (HMS 1&2)',
      category: 'Iron & Steel',
      seller: seller1Id,
      quantity: 50,
      unit: 'tonnes',
      startingPrice: 38000,
      currentHighestBid: 41500,
      bidsCount: 5,
      location: 'Hubli, Karnataka',
      description: 'Clean industrial HMS 1&2 scrap from structural fabrication.',
      isActive: true,
      auction: {
        status: 'active',
        startTime: now,
        endTime: tomorrow,
      },
    },
    {
      name: 'Millberry Copper Wire Scrap',
      category: 'Copper',
      seller: seller1Id,
      quantity: 12,
      unit: 'tonnes',
      startingPrice: 720000,
      currentHighestBid: 745000,
      bidsCount: 8,
      location: 'Pune, Maharashtra',
      description: '99.9% pure bare bright Millberry copper wire scrap.',
      isActive: true,
      auction: {
        status: 'active',
        startTime: now,
        endTime: nextWeek,
      },
    },
    {
      name: 'Industrial Corrugated Paper Bales',
      category: 'Paper',
      seller: seller1Id,
      quantity: 35,
      unit: 'tonnes',
      startingPrice: 16000,
      currentHighestBid: 17800,
      bidsCount: 4,
      location: 'Belagavi, Karnataka',
      description: 'Clean Baled OCC (Old Corrugated Containers) 95/5.',
      isActive: true,
      auction: {
        status: 'active',
        startTime: now,
        endTime: tomorrow,
      },
    },
    {
      name: 'Aluminium Extrusion 6063 Scrap',
      category: 'Aluminium',
      seller: seller1Id,
      quantity: 20,
      unit: 'tonnes',
      startingPrice: 210000,
      currentHighestBid: 224000,
      bidsCount: 6,
      location: 'Hubli, Karnataka',
      description: 'Clean 6063 aluminium profile cuttings, unpainted.',
      isActive: true,
      auction: {
        status: 'active',
        startTime: now,
        endTime: nextWeek,
      },
    },
    {
      name: 'Treated Hardwood Pallet Scrap',
      category: 'Wood',
      seller: seller1Id,
      quantity: 15,
      unit: 'tonnes',
      startingPrice: 7500,
      currentHighestBid: 8200,
      bidsCount: 3,
      location: 'Pune, Maharashtra',
      description: 'Dry wooden shipping pallets, clean and sorted.',
      isActive: true,
      auction: {
        status: 'active',
        startTime: now,
        endTime: tomorrow,
      },
    },
    {
      name: 'HDPE Drum Regrind Flakes',
      category: 'Plastic',
      seller: seller1Id,
      quantity: 18,
      unit: 'tonnes',
      startingPrice: 85000,
      currentHighestBid: 89000,
      bidsCount: 4,
      location: 'Belagavi, Karnataka',
      description: 'Washed blue HDPE drum regrind flakes ready for extrusion.',
      isActive: true,
      auction: {
        status: 'active',
        startTime: now,
        endTime: tomorrow,
      },
    },
  ];

  console.log('Seeding / checking materials...');
  for (const m of materialsToSeed) {
    const existing = await Material.findOne({ name: m.name });
    if (!existing) {
      await Material.create(m);
      console.log(`Created material listing: ${m.name} (${m.category})`);
    } else {
      await Material.findByIdAndUpdate(existing._id, { ...m, isActive: true });
      console.log(`Updated material listing: ${m.name}`);
    }
  }

  const finalUserCount = await User.countDocuments();
  const finalSellerCount = await User.countDocuments({ role: 'seller' });
  const finalBuyerCount = await User.countDocuments({ role: 'buyer' });
  const finalPendingKYC = await User.countDocuments({ verificationStatus: 'pending' });
  const finalListingCount = await Material.countDocuments({ isActive: true });
  const finalActiveAuctions = await Material.countDocuments({ 'auction.status': 'active' });

  console.log('=== SEED SUMMARY ===');
  console.log('Total Users:', finalUserCount);
  console.log('Sellers:', finalSellerCount);
  console.log('Buyers:', finalBuyerCount);
  console.log('Pending KYC:', finalPendingKYC);
  console.log('Total Listings:', finalListingCount);
  console.log('Active Auctions:', finalActiveAuctions);

  process.exit(0);
}

seedData().catch(e => {
  console.error('Seed error:', e);
  process.exit(1);
});
