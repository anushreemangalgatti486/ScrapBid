import React from 'react'
import BuyerProfile from '../buyer/BuyerProfile'
import SellerPaymentPreferences from './SellerPaymentPreferences'

export default function SellerProfile({ setTitle }) {
  return (
    <div style={{ maxWidth: 840 }}>
      <BuyerProfile setTitle={setTitle} />
      <SellerPaymentPreferences />
    </div>
  )
}
