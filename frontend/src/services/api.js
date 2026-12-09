import axios from 'axios'
import { getStoredToken, removeStoredToken } from '../utils/token'

const API_BASE_URL = (import.meta.env.VITE_API_URL || '/api').trim().replace(/\/+$/, '')

const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: 45000,
  headers: { 'Content-Type': 'application/json' },
})

// Request interceptor — attach token
api.interceptors.request.use(
  config => {
    const token = getStoredToken()
    if (token) config.headers.Authorization = `Bearer ${token}`
    return config
  },
  error => Promise.reject(error)
)

// Response interceptor — handle auth errors globally
api.interceptors.response.use(
  response => response,
  error => {
    if (error.response?.status === 401) {
      removeStoredToken()
      delete api.defaults.headers.common['Authorization']
      // Redirect to login if not already there
      if (!window.location.pathname.includes('/auth/')) {
        window.location.href = '/auth/login'
      }
    }
    return Promise.reject(error)
  }
)

export default api

// Convenience helpers
export const authAPI = {
  login:       (data) => api.post('/auth/login', data),
  googleLogin: (data) => api.post('/auth/google', data),
  register:    (data) => api.post('/auth/register', data),
  me:          ()     => api.get('/auth/me'),
  forgot:      (email)=> api.post('/auth/forgot-password', { email }),
  reset:       (data) => api.post('/auth/reset-password', data),
}

export const materialsAPI = {
  getAll:    (params) => api.get('/materials', { params }),
  getOne:    (id)     => api.get(`/materials/${id}`),
  create:    (data)   => api.post('/materials', data, { headers: { 'Content-Type': 'multipart/form-data' } }),
  update:    (id, d)  => api.put(`/materials/${id}`, d),
  delete:    (id)     => api.delete(`/materials/${id}`),
  getMine:   (params) => api.get('/materials/mine', { params }),
  acceptBid: (id)     => api.post(`/materials/${id}/accept-bid`),
  activate:  (id)     => api.post(`/materials/${id}/activate`),
}

export const bidsAPI = {
  place:    (materialId, amount) => api.post(`/bids/${materialId}`, { amount }),
  getForMaterial: (id) => api.get(`/bids/material/${id}`),
  getMyBids:      ()   => api.get('/bids/mine'),
}

export const auctionsAPI = {
  getActive:    ()   => api.get('/auctions/active'),
  getOne:       (id) => api.get(`/auctions/${id}`),
  close:        (id) => api.post(`/auctions/${id}/close`),
}

export const transactionsAPI = {
  getMine:       () => api.get('/transactions/mine'),
  getOne:        (id) => api.get(`/transactions/${id}`),
  accept:        (id) => api.post(`/transactions/${id}/accept`),
  schedulePickup:(id, data) => api.post(`/transactions/${id}/schedule-pickup`, data),
  collect:       (id) => api.post(`/transactions/${id}/collect`),
  initiate:      (id) => api.post(`/transactions/${id}/initiate`),
  confirm:       (id, data) => api.post(`/transactions/${id}/confirm`, data || {}),
  cancel:        (id) => api.post(`/transactions/${id}/cancel`),
  submitWeight:  (id, data) => {
    const isFormData = data instanceof FormData
    return api.post(`/transactions/${id}/weight/submit`, data, isFormData ? { headers: { 'Content-Type': 'multipart/form-data' } } : {})
  },
  confirmWeight: (id, data) => api.post(`/transactions/${id}/weight/confirm`, data || {}),
  disputeWeight: (id, data) => {
    const isFormData = data instanceof FormData
    return api.post(`/transactions/${id}/weight/dispute`, data, isFormData ? { headers: { 'Content-Type': 'multipart/form-data' } } : {})
  },
  respondDispute: (id, data) => {
    const isFormData = data instanceof FormData
    return api.post(`/transactions/${id}/weight/dispute/respond`, data, isFormData ? { headers: { 'Content-Type': 'multipart/form-data' } } : {})
  },
  getReceipt:    (id) => api.get(`/transactions/${id}/receipt`),
}

export const paymentAPI = {
  // New Redesigned Payment Endpoints (50% Advance & Remaining Balance Settlement)
  createOrder:     (transactionId, upiApp, stage) => api.post('/payments/create-order', { transactionId, upiApp, stage }),
  verify:          (data) => api.post('/payments/verify', data),
  payBankTransfer: (data) => {
    const isFormData = data instanceof FormData
    return api.post('/payments/pay-bank-transfer', data, isFormData ? { headers: { 'Content-Type': 'multipart/form-data' } } : {})
  },
  payCash:         (data) => api.post('/payments/pay-cash', data),
  confirmPayment:  (data) => api.post('/payments/confirm-payment', data),
  disputePayment:  (data) => api.post('/payments/dispute-payment', data),
  mockPay:         (data) => api.post('/payments/mock-pay', data),
  getReceipt:      (id) => api.get(`/payments/receipt/${id}`),
  getAdminSummary: () => api.get('/payments/admin/summary'),

  // Backward compatibility shims
  mockAdvance:     (transactionId, data) => api.post('/payments/mock-pay', { transactionId, ...(data || {}) }),
  offlinePay:      (id, data) => {
    const isFormData = data instanceof FormData
    return api.post('/payments/pay-cash', isFormData ? data : { transactionId: id, ...(data || {}) })
  },
  verifyOffline:   (id, data) => api.post('/payments/confirm-payment', { transactionId: id, action: 'confirm', ...(data || {}) }),
  disputeOffline:  (id, data) => api.post('/payments/dispute-payment', { transactionId: id, ...(data || {}) }),
  recordWeighment: (id, weighment) => api.post(`/transactions/${id}/weight/submit`, { finalWeighment: weighment }),
  settle:          (id) => api.post('/payments/confirm-payment', { transactionId: id, action: 'confirm' }),
  processRefund:   (id, data) => api.post(`/payments/transactions/${id}/process-refund`, data || {}),
}

export const buyerAPI = {
  getStats:    () => api.get('/buyer/stats'),
  getAnalytics:() => api.get('/buyer/analytics'),
}

export const sellerAPI = {
  getStats:    () => api.get('/seller/stats'),
  getAnalytics:() => api.get('/seller/analytics'),
}

export const notificationsAPI = {
  getMine:   () => api.get('/notifications'),
  markRead:  (id) => api.patch(`/notifications/${id}/read`),
  markAllRead: () => api.patch('/notifications/read-all'),
}

export const adminAPI = {
  getUsers:        (params) => api.get('/admin/users', { params }),
  suspendUser:     (id, active) => api.post(`/admin/users/${id}/suspend`, { active }),
  deleteUser:      (id)     => api.delete(`/admin/users/${id}`),
  getPending:      ()       => api.get('/admin/verifications/pending'),
  approve:         (id)     => api.post(`/admin/verifications/${id}/approve`),
  reject:          (id, r)  => api.post(`/admin/verifications/${id}/reject`, { reason: r }),
  getListings:     (params) => api.get('/admin/listings', { params }),
  removeListing:   (id)     => api.delete(`/admin/listings/${id}`),
  getStats:        ()       => api.get('/admin/stats'),
  getTransactions: ()       => api.get('/admin/transactions'),
  deleteTransaction: (id)   => api.delete(`/admin/transactions/${id}`),
  cleanupOrphanedTransactions: () => api.post('/admin/transactions/cleanup-orphaned'),
  getAuctions:     (params) => api.get('/admin/auctions', { params }),
  closeAuction:    (id)     => api.post(`/admin/auctions/${id}/close`),
  getSettings:          ()       => api.get('/admin/settings'),
  updateSettings:       (data)   => api.put('/admin/settings', data),
  resolveWeightDispute: (id, data) => api.post(`/admin/transactions/${id}/weight/resolve`, data),
  getReports:           ()       => api.get('/admin/reports'),
  getAuditLogs:         (params) => api.get('/admin/audit-logs', { params }),
}

export const businessAPI = {
  submitVerification: (data) => api.post('/business/verify', data, { headers: { 'Content-Type': 'multipart/form-data' } }),
  getProfile:         ()     => api.get('/business/profile'),
  updateProfile:      (data) => api.put('/business/profile', data),
  getPaymentPreferences: () => api.get('/business/payment-preferences'),
  updatePaymentPreferences: (data) => {
    const isFormData = data instanceof FormData
    return api.put('/business/payment-preferences', data, isFormData ? { headers: { 'Content-Type': 'multipart/form-data' } } : {})
  },
}

export const qualityAPI = {
  getMeta:               () => api.get('/quality/meta'),
  getForTransaction:     (txId) => api.get(`/quality/transaction/${txId}`),
  uploadImages:          (txId, data) => api.post(`/quality/transaction/${txId}/images`, data, { headers: { 'Content-Type': 'multipart/form-data' } }),
  verifyOk:              (txId, notes) => api.post(`/quality/transaction/${txId}/verify-ok`, { notes }),
  reportIssue:           (txId, data) => api.post(`/quality/transaction/${txId}/report`, data, { headers: { 'Content-Type': 'multipart/form-data' } }),
  sellerRespond:         (txId, data) => api.post(`/quality/transaction/${txId}/seller-respond`, data),
  buyerRespondProposal:  (txId, data) => api.post(`/quality/transaction/${txId}/buyer-respond-proposal`, data),
  escalate:              (txId, reason) => api.post(`/quality/transaction/${txId}/escalate`, { reason }),
  adminGetDisputes:      (params) => api.get('/quality/admin/disputes', { params }),
  adminResolveDispute:   (txId, data) => api.post(`/quality/admin/disputes/${txId}/resolve`, data),
  rateSeller:            (txId, data) => api.post(`/quality/transaction/${txId}/rate`, data),
  getSellerRatings:      (sellerId) => api.get(`/quality/seller/${sellerId}/ratings`),
}
