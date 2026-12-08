/**
 * Shared frontend input sanitization and validation utilities.
 * Keeps UI validation synchronized with backend/utils/validators.js.
 */

export const MOBILE_REGEX = /^[6-9]\d{9}$/
export const ACCOUNT_NUMBER_REGEX = /^\d{9,18}$/
export const IFSC_REGEX = /^[A-Z]{4}0[A-Z0-9]{6}$/
export const ACCOUNT_HOLDER_REGEX = /^[A-Za-z]+(?:\s+[A-Za-z]+)*$/
export const UPI_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{1,254}@[a-zA-Z]{2,64}$/
export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
export const PINCODE_REGEX = /^[1-9]\d{5}$/
export const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/
export const BANK_NAME_REGEX = /^[A-Za-z][A-Za-z\s.&()-]{1,79}$/
export const PERSON_NAME_REGEX = /^[A-Za-z][A-Za-z\s.'-]{1,79}$/
export const PLACE_NAME_REGEX = /^[A-Za-z][A-Za-z\s.-]{1,59}$/
export const UTR_REGEX = /^[A-Za-z0-9-/]{4,40}$/

export const collapseSpaces = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '')

/**
 * Sanitizes Indian mobile input to digits only (max 10 digits).
 * Handles +91 / 91 prefix cleanly when a 12-digit number is pasted/autofilled.
 */
export function sanitizeMobileInput(raw) {
  const str = String(raw || '')
  const hadInvalidChars = /[^0-9+\s-]/.test(str) || /[a-zA-Z]/.test(str)
  let digits = str.replace(/\D/g, '')
  if (digits.length === 12 && digits.startsWith('91')) {
    digits = digits.slice(2)
  }
  const exceededLength = digits.length > 10
  return {
    value: digits.slice(0, 10),
    hadInvalidChars,
    exceededLength,
  }
}

/**
 * Sanitizes digits-only input WITHOUT silently truncating digit length
 * (used for sensitive financial numbers like Bank Account Number).
 */
export function sanitizeDigitsNoTruncate(raw) {
  const str = String(raw || '')
  const hadInvalidChars = /\D/.test(str)
  return {
    value: str.replace(/\D/g, ''),
    hadInvalidChars,
  }
}

/**
 * Sanitizes IFSC code input: auto-uppercase, strips spaces/symbols, no length truncation on paste.
 */
export function sanitizeIfscInput(raw) {
  const str = String(raw || '')
  const hadInvalidChars = /[^a-zA-Z0-9]/.test(str)
  return {
    value: str.toUpperCase().replace(/[^A-Z0-9]/g, ''),
    hadInvalidChars,
  }
}

/**
 * Sanitizes Account Holder Name: keeps letters and single spaces; flags digits/symbols.
 */
export function sanitizeAccountHolderInput(raw) {
  const str = String(raw || '')
  const hadInvalidChars = /[^A-Za-z\s]/.test(str)
  const cleaned = str
    .replace(/[^A-Za-z\s]/g, '')
    .replace(/^\s+/, '')
    .replace(/\s{2,}/g, ' ')
  return {
    value: cleaned,
    hadInvalidChars,
  }
}

/**
 * Sanitizes UPI ID: strips spaces and flags if spaces were entered/pasted.
 */
export function sanitizeUpiInput(raw) {
  const str = String(raw || '')
  const hadSpaces = /\s/.test(str)
  return {
    value: str.replace(/\s+/g, ''),
    hadSpaces,
  }
}

/**
 * Sanitizes Indian 6-digit PIN code: digits only, max 6 digits.
 */
export function sanitizePincodeInput(raw) {
  const str = String(raw || '')
  const hadInvalidChars = /\D/.test(str)
  return {
    value: str.replace(/\D/g, '').slice(0, 6),
    hadInvalidChars,
  }
}

export function validateMobileNumber(raw, { required = true } = {}) {
  const val = String(raw || '').trim()
  if (!val) return required ? 'Mobile number is required.' : ''
  if (/\D/.test(val)) return 'Mobile number must contain digits only.'
  if (val.length !== 10) return 'Mobile number must be exactly 10 digits.'
  if (!MOBILE_REGEX.test(val)) return 'Enter a valid 10-digit Indian mobile number starting with 6, 7, 8, or 9.'
  return ''
}

export function validateAccountNumber(raw, { required = false } = {}) {
  const val = String(raw || '').trim()
  if (!val) return required ? 'Bank account number is required.' : ''
  if (/\D/.test(val)) return 'Bank account number must contain digits only.'
  if (val.length < 9 || val.length > 18) return 'Bank account number must be between 9 and 18 digits.'
  return ''
}

export function validateIfscCode(raw, { required = false } = {}) {
  const val = String(raw || '').trim()
  if (!val) return required ? 'IFSC code is required.' : ''
  if (/[^a-zA-Z0-9]/.test(val)) return 'IFSC code cannot contain spaces or special characters.'
  const code = val.toUpperCase()
  if (code.length !== 11) return 'IFSC code must be exactly 11 characters (e.g. SBIN0004521).'
  if (!/^[A-Z]{4}/.test(code)) return 'First 4 characters of IFSC code must be letters.'
  if (code[4] !== '0') return '5th character of IFSC code must be 0.'
  if (!IFSC_REGEX.test(code)) return 'Last 6 characters of IFSC code must be alphanumeric.'
  return ''
}

export function validateAccountHolderName(raw, { required = false } = {}) {
  const cleaned = collapseSpaces(raw)
  if (!cleaned) return required ? 'Account holder name is required.' : ''
  if (!ACCOUNT_HOLDER_REGEX.test(cleaned)) return 'Account holder name must contain only letters and spaces.'
  if (cleaned.length < 2 || cleaned.length > 80) return 'Account holder name must be between 2 and 80 characters.'
  return ''
}

export function validateUpiId(raw, { required = false } = {}) {
  const val = String(raw || '').trim()
  if (!val) return required ? 'UPI ID is required.' : ''
  if (/\s/.test(val)) return 'UPI ID cannot contain spaces.'
  if (val.includes('..') || !UPI_REGEX.test(val)) {
    return 'Enter a valid UPI ID (e.g. yourname@okhdfcbank or 9876543210@paytm).'
  }
  return ''
}

export function validateBankName(raw, { required = false } = {}) {
  const cleaned = collapseSpaces(raw)
  if (!cleaned) return required ? 'Bank name is required.' : ''
  if (!BANK_NAME_REGEX.test(cleaned)) return 'Enter a valid bank name (letters, spaces, and basic punctuation only).'
  return ''
}

export function validateEmail(raw, { required = true } = {}) {
  const val = String(raw || '').trim()
  if (!val) return required ? 'Email address is required.' : ''
  if (!EMAIL_REGEX.test(val)) return 'Enter a valid email address.'
  return ''
}

export function validatePincode(raw, { required = true } = {}) {
  const val = String(raw || '').trim()
  if (!val) return required ? 'PIN code is required.' : ''
  if (!PINCODE_REGEX.test(val)) return 'Enter a valid 6-digit Indian PIN code (cannot start with 0).'
  return ''
}

export function validateGstin(raw, { required = false } = {}) {
  const val = String(raw || '').trim().toUpperCase()
  if (!val) return required ? 'GSTIN is required.' : ''
  if (!GSTIN_REGEX.test(val)) return 'Enter a valid 15-character GSTIN (e.g. 29ABCDE1234F1Z5).'
  return ''
}

export function validatePersonName(raw, { required = true, label = 'Full name' } = {}) {
  const cleaned = collapseSpaces(raw)
  if (!cleaned) return required ? `${label} is required.` : ''
  if (!PERSON_NAME_REGEX.test(cleaned)) return `${label} must start with a letter and use valid name characters only.`
  return ''
}

export function validatePlaceName(raw, { required = true, label = 'Field' } = {}) {
  const cleaned = collapseSpaces(raw)
  if (!cleaned) return required ? `${label} is required.` : ''
  if (!PLACE_NAME_REGEX.test(cleaned)) return `${label} must contain letters and spaces only.`
  return ''
}

export function validateTextLength(raw, { required = true, min = 2, max = 200, label = 'Field' } = {}) {
  const cleaned = collapseSpaces(raw)
  if (!cleaned) return required ? `${label} is required.` : ''
  if (cleaned.length < min || cleaned.length > max) {
    return `${label} must be between ${min} and ${max} characters.`
  }
  return ''
}

export function validatePositiveNumber(raw, { required = true, min = 0.01, max = 1e9, label = 'Value' } = {}) {
  if (raw === undefined || raw === null || String(raw).trim() === '') {
    return required ? `${label} is required.` : ''
  }
  const num = Number(raw)
  if (!Number.isFinite(num) || num < min || num > max) {
    return `${label} must be between ${min} and ${max.toLocaleString('en-IN')}.`
  }
  return ''
}

export function validateUtrReference(raw, { required = true } = {}) {
  const val = String(raw || '').trim()
  if (!val) return required ? 'UTR / Transaction reference is required.' : ''
  if (/\s/.test(val) || !UTR_REGEX.test(val)) {
    return 'Enter 4–40 characters (letters, digits, - or /) with no spaces.'
  }
  return ''
}

export const PASSWORD_MIN_LENGTH = 8
export const PASSWORD_MAX_LENGTH = 64

export function evaluatePasswordRules(raw) {
  const val = typeof raw === 'string' ? raw : ''
  const rules = [
    {
      key: 'length',
      label: '8–64 characters',
      met: val.length >= PASSWORD_MIN_LENGTH && val.length <= PASSWORD_MAX_LENGTH,
    },
    {
      key: 'uppercase',
      label: 'At least 1 uppercase letter (A–Z)',
      met: /[A-Z]/.test(val),
    },
    {
      key: 'lowercase',
      label: 'At least 1 lowercase letter (a–z)',
      met: /[a-z]/.test(val),
    },
    {
      key: 'digit',
      label: 'At least 1 numeric digit (0–9)',
      met: /\d/.test(val),
    },
    {
      key: 'special',
      label: 'At least 1 special character (!@#$...)',
      met: /[^A-Za-z0-9\s]/.test(val),
    },
    {
      key: 'noSpaces',
      label: 'No spaces or whitespace',
      met: val.length > 0 && !/\s/.test(val),
    },
  ]

  const metCount = rules.filter((r) => r.met).length
  const hasSpaces = /\s/.test(val)
  let strength = { level: '', label: '', percent: 0 }
  if (val.length > 0) {
    if (metCount === rules.length) {
      strength = { level: 'strong', label: 'Strong', percent: 100 }
    } else if (!hasSpaces && val.length >= PASSWORD_MIN_LENGTH && val.length <= PASSWORD_MAX_LENGTH && metCount >= 4) {
      strength = { level: 'medium', label: 'Medium', percent: 66 }
    } else {
      strength = { level: 'weak', label: 'Weak', percent: 33 }
    }
  }

  return { rules, metCount, allMet: metCount === rules.length, strength }
}

export function validatePassword(raw, { required = true } = {}) {
  const val = typeof raw === 'string' ? raw : ''
  if (!val) return required ? 'Password is required.' : ''
  if (/\s/.test(val)) return 'Password must not contain spaces or whitespace.'
  if (val.length < PASSWORD_MIN_LENGTH) return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`
  if (val.length > PASSWORD_MAX_LENGTH) return `Password must not exceed ${PASSWORD_MAX_LENGTH} characters.`
  if (!/[A-Z]/.test(val)) return 'Password must include at least one uppercase letter.'
  if (!/[a-z]/.test(val)) return 'Password must include at least one lowercase letter.'
  if (!/\d/.test(val)) return 'Password must include at least one numeric digit.'
  if (!/[^A-Za-z0-9\s]/.test(val)) return 'Password must include at least one special character.'
  return ''
}
