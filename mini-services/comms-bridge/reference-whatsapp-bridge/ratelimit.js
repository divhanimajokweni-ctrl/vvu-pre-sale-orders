import config from './config.js'

// Simple in-memory rate limiter
const rateLimits = new Map()

// Check if request is allowed
const checkRateLimit = (identifier) => {
  const now = Date.now()
  const windowMs = 60 * 1000 // 1 minute window
  
  // Clean up old entries
  for (const [key, timestamps] of rateLimits.entries()) {
    const filtered = timestamps.filter(ts => now - ts < windowMs)
    if (filtered.length === 0) {
      rateLimits.delete(key)
    } else {
      rateLimits.set(key, filtered)
    }
  }
  
  // Get or create entry for this identifier
  let timestamps = rateLimits.get(identifier) || []
  timestamps = timestamps.filter(ts => now - ts < windowMs)
  
  // Check if limit exceeded
  if (timestamps.length >= config.rateLimitMax) {
    return false
  }
  
  // Add current request
  timestamps.push(now)
  rateLimits.set(identifier, timestamps)
  
  return true
}

// Get remaining requests for an identifier
const getRemaining = (identifier) => {
  const now = Date.now()
  const windowMs = 60 * 1000
  
  const timestamps = rateLimits.get(identifier) || []
  const recent = timestamps.filter(ts => now - ts < windowMs)
  
  return Math.max(0, config.rateLimitMax - recent.length)
}

// Reset rate limit for an identifier
const resetRateLimit = (identifier) => {
  rateLimits.delete(identifier)
}

// Clear all rate limits
const clearAllRateLimits = () => {
  rateLimits.clear()
}

export {
  checkRateLimit,
  getRemaining,
  resetRateLimit,
  clearAllRateLimits,
}
