/**
 * imageUrl.js — Centralized utility for resolving material and profile image URLs
 */

// If VITE_API_URL is configured (e.g. http://localhost:5002/api), strip trailing /api
const RAW_API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5002/api'
export const BACKEND_ORIGIN = RAW_API_URL.replace(/\/api\/?$/, '')

/**
 * Resolves an image path/URL to a fully qualified, displayable image URL.
 * Handles:
 * - Direct web URLs: https://... or http://... or data:...
 * - Relative backend paths: /uploads/abc.png or uploads\abc.png
 * - Cloudinary or S3 URLs
 */
export function getImageUrl(pathOrUrl, fallback = null) {
  if (!pathOrUrl || typeof pathOrUrl !== 'string') return fallback
  const trimmed = pathOrUrl.trim()
  if (!trimmed || trimmed === 'null' || trimmed === 'undefined') return fallback
  if (/^blob:/i.test(trimmed)) return fallback

  if (/^http:\/\/res\.cloudinary\.com\//i.test(trimmed)) {
    return trimmed.replace(/^http:\/\//i, 'https://')
  }

  // If already absolute or data URL, return as-is
  if (/^(https?:|\/\/|data:)/i.test(trimmed)) {
    return trimmed
  }

  // Normalize Windows backslashes
  let clean = trimmed.replace(/\\/g, '/')
  if (!clean.startsWith('/')) {
    clean = '/' + clean
  }

  // For /uploads/... paths, point to backend origin
  if (clean.startsWith('/uploads/')) {
    return `${BACKEND_ORIGIN}${clean}`
  }

  return clean
}

/**
 * Checks if current user device is a mobile phone / tablet
 */
export function isMobileDevice() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false
  const ua = navigator.userAgent || navigator.vendor || window.opera || ''
  const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0)
  const isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua)
  const isSmallScreen = window.innerWidth <= 768
  return isMobileUA || (isTouch && isSmallScreen)
}
