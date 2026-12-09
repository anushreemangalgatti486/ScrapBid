import React from 'react'
import BuyerProfile from '../buyer/BuyerProfile'
import SellerPaymentPreferences from './SellerPaymentPreferences'
import { SellerReviewsList } from '../common/SellerRatingSection'
import { useAuth } from '../../context/AuthContext'

export default function SellerProfile({ setTitle }) {
  const { user } = useAuth()
  return (
    <div style={{ maxWidth: 840 }}>
      <BuyerProfile setTitle={setTitle} />
      <SellerPaymentPreferences />
      {user?._id && (
        <div className="card" style={{ padding: 20, marginTop: 18 }}>
          <h3 style={{ margin: '0 0 8px', fontSize: '1.05rem', fontWeight: 800 }}>Seller Performance &amp; Buyer Reviews</h3>
          <SellerReviewsList
            sellerId={user._id}
            initialAverage={user.ratingAverage || 0}
            initialCount={user.ratingCount || 0}
          />
        </div>
      )}
    </div>
  )
}
