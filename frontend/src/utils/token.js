/**
 * Tab-isolated Token Storage Utility
 *
 * Uses sessionStorage as the primary storage so that multiple browser tabs
 * can each be logged in as different roles (e.g. Admin in Tab 1, Seller in Tab 2, Buyer in Tab 3)
 * in the same browser window without overwriting each other.
 */

const TOKEN_KEY = 'sb_token'

export function getStoredToken() {
  const sessionToken = sessionStorage.getItem(TOKEN_KEY)
  if (sessionToken) return sessionToken

  // One-time migration/fallback if a token exists in localStorage
  const localToken = localStorage.getItem(TOKEN_KEY)
  if (localToken) {
    sessionStorage.setItem(TOKEN_KEY, localToken)
    return localToken
  }
  return null
}

export function setStoredToken(token) {
  if (token) {
    sessionStorage.setItem(TOKEN_KEY, token)
    // Clear localStorage so newly opened blank tabs start fresh for different logins
    localStorage.removeItem(TOKEN_KEY)
  }
}

export function removeStoredToken() {
  sessionStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(TOKEN_KEY)
}
