import React, { useRef } from 'react'
import {
  FileText,
  Printer,
  Download,
  X,
  CheckCircle2,
  Clock,
  ShieldCheck,
  Building,
  User,
  Scale,
  CreditCard,
  Banknote,
  Smartphone
} from 'lucide-react'
import { format } from 'date-fns'
import { getReconciled } from '../../utils/reconciledTransaction'

export default function TransactionReceiptModal({ isOpen, onClose, tx }) {
  const printRef = useRef(null)

  if (!isOpen || !tx) return null

  const handlePrint = () => {
    window.print()
  }

  const txIdShort = String(tx._id || '').slice(-8).toUpperCase()
  const orderId = tx.orderId || `ORD-${new Date().getFullYear()}-${String(tx._id || '').slice(-5).toUpperCase()}`
  const receiptNumber = tx.receiptNumber || `RCP-${new Date().getFullYear()}-${txIdShort}`

  const txDate = tx.completedAt
    ? format(new Date(tx.completedAt), 'dd MMMM yyyy, hh:mm a')
    : tx.paidAt
    ? format(new Date(tx.paidAt), 'dd MMMM yyyy, hh:mm a')
    : tx.createdAt
    ? format(new Date(tx.createdAt), 'dd MMMM yyyy, hh:mm a')
    : '—'

  const r = getReconciled(tx)
  const ratePerKg = r.ratePerKg
  const initialQty = r.initialQuantity
  const verifiedWeight = r.effectiveWeight
  const unit = tx.unit || 'kg'
  const materialTotal = r.scrapValue
  const finalAmount = materialTotal

  // Admin Platform Commission (1% Buyer + 1% Seller = 2% Admin)
  const buyerCommissionRate = r.buyerCommissionRate
  const sellerCommissionRate = r.sellerCommissionRate
  const buyerCommission = r.buyerCommission
  const sellerCommission = r.sellerCommission
  const totalCommission = r.totalCommission
  const totalBuyerPayable = r.totalBuyerPayable
  const sellerPayout = r.sellerPayout

  const advancePct = r.advancePercentage
  const advanceAmount = r.buyerAdvanceAmount
  const advancePaid = r.isAdvancePaidVerified
  const balanceInstallment = r.buyerBalanceAmount
  const outstandingBalance = r.buyerOutstandingBalance
  const balancePaid = r.isBalancePaidVerified || r.isLegacyPaidVerified

  const isCompleted = r.isCompleted
  const paymentMethodStr = (tx.balancePaymentMethod && tx.balancePaymentMethod !== 'none'
    ? tx.balancePaymentMethod
    : (tx.paymentMethod && tx.paymentMethod !== 'none' ? tx.paymentMethod : tx.advancePaymentMethod || 'UPI')).toUpperCase()
  const paymentStatusStr = r.paymentStatusLabel || (tx.paymentStatus || 'PENDING').toUpperCase()

  const buyerName = tx.buyer?.businessName || tx.buyer?.name || 'Verified Buyer'
  const sellerName = tx.seller?.businessName || tx.seller?.name || 'Verified Seller'

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(15, 23, 42, 0.75)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
        overflowY: 'auto',
      }}
      onClick={onClose}
    >
      <div
        style={{
          background: '#ffffff',
          borderRadius: 20,
          maxWidth: 680,
          width: '100%',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          maxHeight: '90vh',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Toolbar (hidden during print) */}
        <div
          className="no-print"
          style={{
            padding: '16px 24px',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            background: '#f8fafc',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileText size={18} color="#166534" />
            <span style={{ fontWeight: 700, fontSize: '0.95rem', color: '#1e293b' }}>
              Official Transaction Receipt
            </span>
            <span style={{ fontFamily: 'monospace', fontSize: '0.8rem', background: '#e2e8f0', padding: '2px 8px', borderRadius: 6 }}>
              {receiptNumber}
            </span>
          </div>

          <div style={{ display: 'flex', gap: 10 }}>
            <button
              onClick={handlePrint}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '6px 14px',
                borderRadius: 8,
                background: '#166534',
                color: '#ffffff',
                border: 'none',
                fontWeight: 600,
                fontSize: '0.825rem',
                cursor: 'pointer',
              }}
            >
              <Printer size={15} /> Print / Save PDF
            </button>
            <button
              onClick={onClose}
              style={{
                background: 'transparent',
                border: 'none',
                color: '#64748b',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
              }}
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Printable Receipt Body */}
        <div
          ref={printRef}
          style={{
            padding: 32,
            overflowY: 'auto',
            color: '#1e293b',
            fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
          }}
        >
          {/* Header */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              borderBottom: '2.5px solid #166534',
              paddingBottom: 20,
              marginBottom: 24,
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 8,
                    background: '#166534',
                    color: '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontWeight: 900,
                    fontSize: '1.1rem',
                  }}
                >
                  SB
                </div>
                <span style={{ fontSize: '1.45rem', fontWeight: 900, color: '#166534', letterSpacing: '-0.02em' }}>
                  ScrapBid
                </span>
              </div>
              <p style={{ margin: 0, fontSize: '0.8rem', color: '#64748b' }}>
                India's Verified B2B Scrap Marketplace
              </p>
              <p style={{ margin: '2px 0 0', fontSize: '0.75rem', color: '#15803d', fontWeight: 600 }}>
                Direct Scrap Settlement · Actual Weight Verified
              </p>
            </div>

            <div style={{ textAlign: 'right' }}>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  background: isCompleted ? '#dcfce7' : '#eff6ff',
                  color: isCompleted ? '#166534' : '#1d4ed8',
                  padding: '4px 12px',
                  borderRadius: 20,
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  marginBottom: 6,
                }}
              >
                {isCompleted ? <CheckCircle2 size={14} /> : <Clock size={14} />}
                {isCompleted ? 'COMPLETED & SETTLED' : paymentStatusStr}
              </div>
              <div style={{ fontSize: '0.8rem', color: '#64748b', fontFamily: 'monospace' }}>
                Order ID: <strong>{orderId}</strong>
              </div>
              <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>Date: {txDate}</div>
            </div>
          </div>

          {/* Parties Section */}
          <div
            className="sb-resp-grid-2"
            style={{
              gap: 20,
              marginBottom: 24,
              padding: 16,
              background: '#f8fafc',
              borderRadius: 12,
              border: '1px solid #e2e8f0',
            }}
          >
            {/* Buyer */}
            <div>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  color: '#64748b',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  display: 'block',
                  marginBottom: 4,
                }}
              >
                Buyer Details
              </span>
              <strong style={{ fontSize: '0.95rem', color: '#0f172a', display: 'block' }}>
                {buyerName}
              </strong>
              <div style={{ fontSize: '0.8rem', color: '#475569', marginTop: 2 }}>
                Contact: {tx.buyer?.name || '—'}
              </div>
              <div style={{ fontSize: '0.8rem', color: '#475569' }}>
                Email: {tx.buyer?.email || '—'}
              </div>
              {tx.buyer?.phone && (
                <div style={{ fontSize: '0.8rem', color: '#475569' }}>
                  Phone: {tx.buyer.phone}
                </div>
              )}
            </div>

            {/* Seller */}
            <div>
              <span
                style={{
                  fontSize: '0.7rem',
                  fontWeight: 800,
                  color: '#64748b',
                  textTransform: 'uppercase',
                  letterSpacing: '0.05em',
                  display: 'block',
                  marginBottom: 4,
                }}
              >
                Seller Details
              </span>
              <strong style={{ fontSize: '0.95rem', color: '#0f172a', display: 'block' }}>
                {sellerName}
              </strong>
              <div style={{ fontSize: '0.8rem', color: '#475569', marginTop: 2 }}>
                Authorized: {tx.seller?.name || '—'}
              </div>
              <div style={{ fontSize: '0.8rem', color: '#475569' }}>
                Email: {tx.seller?.email || '—'}
              </div>
              {tx.seller?.phone && (
                <div style={{ fontSize: '0.8rem', color: '#475569' }}>
                  Phone: {tx.seller.phone}
                </div>
              )}
            </div>
          </div>

          {/* Material & Trade Table */}
          <div style={{ marginBottom: 24 }}>
            <div className="table-wrapper">
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem', minWidth: 420 }}>
              <thead>
                <tr style={{ background: '#f1f5f9', borderBottom: '1.5px solid #cbd5e1' }}>
                  <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 700, color: '#475569' }}>
                    Material Description
                  </th>
                  <th style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700, color: '#475569' }}>
                    Rate
                  </th>
                  <th style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700, color: '#475569' }}>
                    Weight
                  </th>
                  <th style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700, color: '#475569' }}>
                    Base Scrap Value
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr style={{ borderBottom: '1px solid #e2e8f0' }}>
                  <td style={{ padding: '12px' }}>
                    <strong style={{ color: '#0f172a' }}>{tx.material?.name || 'Scrap Material Lot'}</strong>
                    <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                      Category: {tx.material?.category || 'Industrial Scrap'} • Actual Weighbridge Verified
                    </div>
                  </td>
                  <td style={{ padding: '12px', textAlign: 'right' }}>
                    ₹{ratePerKg.toLocaleString('en-IN')}/{unit}
                  </td>
                  <td style={{ padding: '12px', textAlign: 'right', fontWeight: 700, color: '#166534' }}>
                    {verifiedWeight} {unit}
                  </td>
                  <td style={{ padding: '12px', textAlign: 'right', fontWeight: 800, color: '#0f172a' }}>
                    ₹{materialTotal.toLocaleString('en-IN')}
                  </td>
                </tr>
              </tbody>
              </table>
            </div>

            {/* Platform Commission & Settlement Breakdown Box */}
            <div className="sb-resp-grid-3" style={{ marginTop: 12, padding: 12, background: '#f8fafc', borderRadius: 8, border: '1px solid #e2e8f0', fontSize: '0.8rem' }}>
              <div>
                <span style={{ color: '#64748b', display: 'block', fontSize: '0.72rem' }}>Buyer Side (Total Payable)</span>
                <div style={{ color: '#0f172a', marginTop: 2 }}>Base: ₹{(r.originalScrapValue || materialTotal).toLocaleString('en-IN')}</div>
                {r.approvedQualityDeduction > 0 && (
                  <div style={{ color: '#dc2626', fontWeight: 600 }}>- Quality Deduction: ₹{r.approvedQualityDeduction.toLocaleString('en-IN')} (Final: ₹{materialTotal.toLocaleString('en-IN')})</div>
                )}
                <div style={{ color: '#166534', fontWeight: 600 }}>+ {buyerCommissionRate}% Buyer Fee: ₹{buyerCommission.toLocaleString('en-IN')}</div>
                <strong style={{ color: '#1e40af', fontSize: '0.875rem' }}>Total: ₹{totalBuyerPayable.toLocaleString('en-IN')}</strong>
              </div>
              <div>
                <span style={{ color: '#64748b', display: 'block', fontSize: '0.72rem' }}>Seller Side (Net Payout)</span>
                <div style={{ color: '#0f172a', marginTop: 2 }}>Base: ₹{(r.originalScrapValue || materialTotal).toLocaleString('en-IN')}</div>
                {r.approvedQualityDeduction > 0 && (
                  <div style={{ color: '#dc2626', fontWeight: 600 }}>- Quality Deduction: ₹{r.approvedQualityDeduction.toLocaleString('en-IN')}</div>
                )}
                <div style={{ color: '#b45309', fontWeight: 600 }}>- {sellerCommissionRate}% Seller Fee: ₹{sellerCommission.toLocaleString('en-IN')}</div>
                <strong style={{ color: '#166534', fontSize: '0.875rem' }}>Net: ₹{sellerPayout.toLocaleString('en-IN')}</strong>
              </div>
              <div style={{ textAlign: 'right', borderLeft: '1px dashed #cbd5e1', paddingLeft: 10 }}>
                <span style={{ color: '#166534', display: 'block', fontSize: '0.72rem', fontWeight: 800 }}>Admin Commission ({buyerCommissionRate + sellerCommissionRate}%)</span>
                <div style={{ color: '#64748b', fontSize: '0.72rem', marginTop: 2 }}>{buyerCommissionRate}% Buyer (₹{buyerCommission}) + {sellerCommissionRate}% Seller (₹{sellerCommission})</div>
                <div style={{ fontSize: '1.1rem', fontWeight: 900, color: '#166534', marginTop: 2 }}>₹{totalCommission.toLocaleString('en-IN')}</div>
              </div>
            </div>
          </div>

          {/* Payment Details Section */}
          <div
            style={{
              padding: 16,
              background: '#f8fafc',
              borderRadius: 12,
              border: '1px solid #e2e8f0',
              marginBottom: 24,
            }}
          >
            <span
              style={{
                fontSize: '0.7rem',
                fontWeight: 800,
                color: '#64748b',
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                display: 'block',
                marginBottom: 12,
              }}
            >
              {r.settlementMode === 'single' ? 'Full Settlement Breakdown' : '2-Stage Payment & Settlement Breakdown'}
            </span>

            {/* Stages Table */}
            {r.settlementMode === 'single' ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
                <div style={{ background: '#ffffff', border: balancePaid ? '1.5px solid #86efac' : '1px solid #e2e8f0', borderRadius: 10, padding: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <strong style={{ fontSize: '0.825rem', color: '#166534' }}>Buyer Full Payment</strong>
                    <span style={{ fontSize: '0.7rem', fontWeight: 800, padding: '2px 8px', borderRadius: 4, background: balancePaid ? '#dcfce7' : '#fef3c7', color: balancePaid ? '#15803d' : '#b45309' }}>
                      {balancePaid ? '✓ PAID' : 'PENDING'}
                    </span>
                  </div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#0f172a' }}>
                    ₹{totalBuyerPayable.toLocaleString('en-IN')}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 4 }}>
                    Method: {paymentMethodStr}
                  </div>
                </div>
                <div style={{ background: '#ffffff', border: balancePaid ? '1.5px solid #86efac' : '1px solid #e2e8f0', borderRadius: 10, padding: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <strong style={{ fontSize: '0.825rem', color: '#166534' }}>Seller Net Payout</strong>
                    <span style={{ fontSize: '0.7rem', fontWeight: 800, padding: '2px 8px', borderRadius: 4, background: balancePaid ? '#dcfce7' : '#fef3c7', color: balancePaid ? '#15803d' : '#b45309' }}>
                      {balancePaid ? '✓ RECEIVED' : 'PENDING'}
                    </span>
                  </div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#166534' }}>
                    ₹{sellerPayout.toLocaleString('en-IN')}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 4 }}>
                    After {sellerCommissionRate}% platform fee (−₹{sellerCommission.toLocaleString('en-IN')})
                  </div>
                </div>
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 16 }}>
                {/* Stage 1: Advance */}
                <div style={{ background: '#ffffff', border: advancePaid ? '1.5px solid #86efac' : '1px solid #e2e8f0', borderRadius: 10, padding: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <strong style={{ fontSize: '0.825rem', color: '#166534' }}>Stage 1: {advancePct}% Advance Deposit</strong>
                    <span style={{ fontSize: '0.7rem', fontWeight: 800, padding: '2px 8px', borderRadius: 4, background: advancePaid ? '#dcfce7' : '#fef3c7', color: advancePaid ? '#15803d' : '#b45309' }}>
                      {advancePaid ? '✓ PAID' : 'PENDING'}
                    </span>
                  </div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#0f172a' }}>
                    ₹{advanceAmount.toLocaleString('en-IN')}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#166534', marginTop: 2 }}>
                    Seller Share: ₹{r.sellerAdvanceAmount.toLocaleString('en-IN')}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 2 }}>
                    Method: {tx.advancePaymentMethod ? tx.advancePaymentMethod.toUpperCase() : 'UPI / Bank / Cash'}
                    {tx.advancePaidAt ? ` · ${format(new Date(tx.advancePaidAt), 'dd MMM yyyy')}` : ''}
                  </div>
                </div>

                {/* Stage 2: Remaining Balance */}
                <div style={{ background: '#ffffff', border: balancePaid ? '1.5px solid #86efac' : '1px solid #e2e8f0', borderRadius: 10, padding: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
                    <strong style={{ fontSize: '0.825rem', color: '#166534' }}>Stage 2: Balance ({100 - advancePct}%) on Weighment</strong>
                    <span style={{ fontSize: '0.7rem', fontWeight: 800, padding: '2px 8px', borderRadius: 4, background: balancePaid ? '#dcfce7' : '#fef3c7', color: balancePaid ? '#15803d' : '#b45309' }}>
                      {balancePaid ? '✓ SETTLED' : 'PENDING'}
                    </span>
                  </div>
                  <div style={{ fontSize: '1.25rem', fontWeight: 900, color: '#0f172a' }}>
                    ₹{balanceInstallment.toLocaleString('en-IN')}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#166534', marginTop: 2 }}>
                    Seller Share: ₹{r.sellerBalanceAmount.toLocaleString('en-IN')}
                  </div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: 2 }}>
                    Method: {tx.balancePaymentMethod && tx.balancePaymentMethod !== 'none' ? tx.balancePaymentMethod.toUpperCase() : paymentMethodStr}
                    {tx.balancePaidAt ? ` · ${format(new Date(tx.balancePaidAt), 'dd MMM yyyy')}` : ''}
                  </div>
                </div>
              </div>
            )}

            {/* Total Reconciled Row */}
            <div
              style={{
                marginTop: 14,
                paddingTop: 12,
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: 8,
              }}
            >
              <div style={{ fontSize: '0.8rem', color: '#475569' }}>
                Net Outstanding Balance: <strong style={{ color: outstandingBalance === 0 ? '#166534' : '#b45309' }}>₹{outstandingBalance.toLocaleString('en-IN')}</strong> · Seller Net Payout: <strong style={{ color: '#166534' }}>₹{sellerPayout.toLocaleString('en-IN')}</strong>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: '0.8rem', color: '#64748b', fontWeight: 700 }}>
                  {isCompleted ? 'Total Buyer Paid:' : 'Total Buyer Payable:'}
                </span>
                <span style={{ fontSize: '1.35rem', fontWeight: 900, color: '#166534' }}>
                  ₹{(isCompleted ? r.buyerPaidTotal : totalBuyerPayable).toLocaleString('en-IN')}
                </span>
              </div>
            </div>
          </div>

          {/* Trust Footer */}
          <div
            style={{
              borderTop: '1px dashed #cbd5e1',
              paddingTop: 16,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontSize: '0.75rem',
              color: '#64748b',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <ShieldCheck size={16} color="#166534" />
              <span>Certified B2B Scrap Transaction · Digitally Authenticated</span>
            </div>
            <div style={{ fontFamily: 'monospace', color: '#94a3b8' }}>
              Ref: {tx._id}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
