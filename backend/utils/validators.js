/**
 * Shared backend input validation & sanitization helpers.
 * Never silently truncates financial identifiers (account numbers, IFSC, UTR).
 */

const MOBILE_REGEX = /^[6-9]\d{9}$/
const ACCOUNT_NUMBER_REGEX = /^\d{9,18}$/
const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/
const ACCOUNT_HOLDER_REGEX = /^[A-Za-z]+(?:\s+[A-Za-z]+)*$/
const UPI_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,254}@[a-zA-Z]{2,64}$/
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const PINCODE_REGEX = /^[1-9]\d{5}$/
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/
const BANK_NAME_REGEX = /^[A-Za-z][A-Za-z\s.&()-]{1,79}$/
const PERSON_NAME_REGEX = /^[A-Za-z][A-Za-z\s.'-]{1,79}$/
const PLACE_NAME_REGEX = /^[A-Za-z][A-Za-z\s.-]{1,59}$/
const UTR_REGEX = /^[A-Za-z0-9-/]{4,40}$/

const collapseSpaces = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')

function validateMobileNumber(raw, { required = true } = {}) {
  const val = typeof raw === 'string' ? raw.trim() : ''
  if (!val) return required ? 'Mobile number is required.' : null
  if (/\D/.test(val)) return 'Mobile number must contain digits only (no spaces, letters, or symbols).'
  if (val.length !== 10) return 'Mobile number must be exactly 10 digits.'
  if (!MOBILE_REGEX.test(val)) return 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.'
  return null
}

function validateAccountNumber(raw, { required = false } = {}) {
  const val = typeof raw === 'string' ? raw.trim() : ''
  if (!val) return required ? 'Bank account number is required.' : null
  if (/\D/.test(val)) return 'Bank account number must contain digits only (no letters, spaces, or special characters).'
  if (!ACCOUNT_NUMBER_REGEX.test(val)) return 'Bank account number must be between 9 and 18 digits.'
  return null
}

function validateIfscCode(raw, { required = false } = {}) {
  const rawStr = typeof raw === 'string' ? raw.trim() : ''
  if (!rawStr) return required ? 'IFSC code is required.' : null
  if (/\s/.test(rawStr) || /[^a-zA-Z0-9]/.test(rawStr)) {
    return 'IFSC code must contain only letters and numbers (no spaces or special characters).'
  }
  const code = rawStr.toUpperCase()
  if (code.length !== 11) return 'IFSC code must be exactly 11 characters (e.g. SBIN0004521).'
  if (!/^[A-Z]{4}/.test(code)) return 'First 4 characters of IFSC code must be letters.'
  if (code[4] !== '0') return '5th character of IFSC code must be 0.'
  if (!IFSC_REGEX.test(code)) return 'Last 6 characters of IFSC code must be alphanumeric.'
  return null
}

function validateAccountHolderName(raw, { required = false } = {}) {
  const cleaned = collapseSpaces(raw)
  if (!cleaned) return required ? 'Account holder name is required.' : null
  if (!ACCOUNT_HOLDER_REGEX.test(cleaned)) {
    return 'Account holder name must contain only letters and spaces.'
  }
  if (cleaned.length < 2 || cleaned.length > 80) {
    return 'Account holder name must be between 2 and 80 characters.'
  }
  return null
}

function validateUpiId(raw, { required = false } = {}) {
  const val = typeof raw === 'string' ? raw.trim() : ''
  if (!val) return required ? 'UPI ID is required.' : null
  if (/\s/.test(val)) return 'UPI ID cannot contain spaces.'
  if (val.includes('..') || !UPI_REGEX.test(val)) {
    return 'Enter a valid UPI ID (e.g. yourname@okhdfcbank or 9876543210@paytm).'
  }
  return null
}

function validateBankName(raw, { required = false } = {}) {
  const cleaned = collapseSpaces(raw)
  if (!cleaned) return required ? 'Bank name is required.' : null
  if (!BANK_NAME_REGEX.test(cleaned)) {
    return 'Enter a valid bank name (letters, spaces, and basic punctuation only).'
  }
  return null
}

function validateEmail(raw, { required = true } = {}) {
  const val = typeof raw === 'string' ? raw.trim() : ''
  if (!val) return required ? 'Email address is required.' : null
  if (!EMAIL_REGEX.test(val)) return 'Enter a valid email address.'
  return null
}

function validatePincode(raw, { required = true } = {}) {
  const val = typeof raw === 'string' ? raw.trim() : ''
  if (!val) return required ? 'PIN code is required.' : null
  if (!PINCODE_REGEX.test(val)) return 'Enter a valid 6-digit Indian PIN code.'
  return null
}

function validateGstin(raw, { required = false } = {}) {
  const val = typeof raw === 'string' ? raw.trim().toUpperCase() : ''
  if (!val) return required ? 'GSTIN is required.' : null
  if (!GSTIN_REGEX.test(val)) return 'Enter a valid 15-character GSTIN (e.g. 29ABCDE1234F1Z5).'
  return null
}

function validatePersonName(raw, { required = true, label = 'Full name' } = {}) {
  const cleaned = collapseSpaces(raw)
  if (!cleaned) return required ? `${label} is required.` : null
  if (!PERSON_NAME_REGEX.test(cleaned)) {
    return `${label} must start with a letter and contain valid name characters only.`
  }
  return null
}

function validatePlaceName(raw, { required = true, label = 'Place' } = {}) {
  const cleaned = collapseSpaces(raw)
  if (!cleaned) return required ? `${label} is required.` : null
  if (!PLACE_NAME_REGEX.test(cleaned)) {
    return `${label} must contain letters and spaces only.`
  }
  return null
}

function validatePositiveNumber(raw, { required = true, min = 0.01, max = 1e9, label = 'Value' } = {}) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return required ? `${label} is required.` : null
  }
  const num = Number(raw)
  if (!Number.isFinite(num) || num < min || num > max) {
    return `${label} must be between ${min} and ${max.toLocaleString('en-IN')}.`
  }
  return null
}

function validateUtrReference(raw, { required = true } = {}) {
  const val = typeof raw === 'string' ? raw.trim() : ''
  if (!val) return required ? 'UTR / Transaction reference is required.' : null
  if (/\s/.test(val) || !UTR_REGEX.test(val)) {
    return 'Enter a valid 4–40 character UTR / reference (letters, digits, - or /; no spaces).'
  }
  return null
}

const PASSWORD_MIN_LENGTH = 8
const PASSWORD_MAX_LENGTH = 64

function validatePassword(raw, { required = true } = {}) {
  const val = typeof raw === 'string' ? raw : ''
  if (!val) return required ? 'Password is required.' : null
  if (/\s/.test(val)) return 'Password must not contain spaces or whitespace.'
  if (val.length < PASSWORD_MIN_LENGTH) return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`
  if (val.length > PASSWORD_MAX_LENGTH) return `Password must not exceed ${PASSWORD_MAX_LENGTH} characters.`
  if (!/[A-Z]/.test(val)) return 'Password must include at least one uppercase letter.'
  if (!/[a-z]/.test(val)) return 'Password must include at least one lowercase letter.'
  if (!/\d/.test(val)) return 'Password must include at least one numeric digit.'
  if (!/[^A-Za-z0-9\s]/.test(val)) return 'Password must include at least one special character.'
  return null
}

module.exports = {
  MOBILE_REGEX,
  ACCOUNT_NUMBER_REGEX,
  IFSC_REGEX,
  ACCOUNT_HOLDER_REGEX,
  UPI_REGEX,
  EMAIL_REGEX,
  PINCODE_REGEX,
  GSTIN_REGEX,
  UTR_REGEX,
  PASSWORD_MIN_LENGTH,
  PASSWORD_MAX_LENGTH,
  collapseSpaces,
  validateMobileNumber,
  validateAccountNumber,
  validateIfscCode,
  validateAccountHolderName,
  validateUpiId,
  validateBankName,
  validateEmail,
  validatePincode,
  validateGstin,
  validatePersonName,
  validatePlaceName,
  validatePositiveNumber,
  validateUtrReference,
  validatePassword,
}
