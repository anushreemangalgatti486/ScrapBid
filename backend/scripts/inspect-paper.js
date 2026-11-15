const mongoose = require('mongoose');
require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });

async function check() {
  await mongoose.connect(process.env.MONGODB_URI);
  const User = require('../models/User');
  const Material = require('../models/Material');
  const Bid = require('../models/Bid');
  const Transaction = require('../models/Transaction');

  const buyer = await User.findOne({ email: 'anushreemangalgatti68@gmail.com' });
  console.log('Buyer:', buyer ? { id: buyer._id, name: buyer.name, email: buyer.email } : 'None');

  const papers = await Material.find({ name: /paper/i });
  console.log('Paper Materials count:', papers.length);
  for (const p of papers) {
    console.log('Paper Material:', { id: p._id, name: p.name, status: p.status, auction: p.auction });
  }

  if (buyer) {
    const bids = await Bid.find({ bidder: buyer._id }).populate('material', 'name status auction');
    console.log('Bids found for Anushree:', bids.length);
    console.log('Buyer Bids:', JSON.stringify(bids.map(b => ({
      bidId: b._id,
      materialId: b.material?._id,
      materialName: b.material?.name,
      amount: b.amount,
      status: b.status,
      materialAuction: b.material?.auction,
      createdAt: b.createdAt
    })), null, 2));

    const allTxns = await Transaction.find({}).populate('material', 'name').populate('buyer', 'name email');
    console.log('\nAll Transactions in DB:');
    for (const t of allTxns) {
      console.log({
        id: t._id,
        orderId: t.orderId,
        material: t.material?.name,
        buyer: t.buyer?.email,
        orderStatus: t.orderStatus,
        paymentStatus: t.paymentStatus
      });
    }
  }

  await mongoose.disconnect();
}
check().catch(console.error);
