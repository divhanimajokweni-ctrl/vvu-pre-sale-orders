import crypto from 'crypto'
import config from './config.js'

// Generate a gateway token for the handler
const GATEWAY_TOKEN = process.env.GATEWAY_TOKEN || crypto.randomBytes(32).toString('hex')

// Validate gateway token
const validateGatewayToken = (token) => {
  // Allow empty token for development
  if (!GATEWAY_TOKEN) return true
  return crypto.timingSafeEqual(
    Buffer.from(token),
    Buffer.from(GATEWAY_TOKEN)
  )
}

// Generate a new gateway token
const generateGatewayToken = () => {
  return crypto.randomBytes(32).toString('hex')
}

// Validate phone number is in allowlist
const validatePhone = (phone) => {
  const normalized = phone.replace(/\D/g, '')
  return config.allowedSenders.some(allowed => 
    normalized === allowed || 
    normalized.endsWith(allowed) ||
    allowed.endsWith(normalized)
  )
}

// Generate a signature for a payload
const signPayload = (payload, secret = GATEWAY_TOKEN) => {
  const hmac = crypto.createHmac('sha256', secret)
  hmac.update(JSON.stringify(payload))
  return hmac.digest('hex')
}

// Verify a payload signature
const verifyPayload = (payload, signature, secret = GATEWAY_TOKEN) => {
  const expected = signPayload(payload, secret)
  return crypto.timingSafeEqual(
    Buffer.from(signature),
    Buffer.from(expected)
  )
}

export {
  GATEWAY_TOKEN,
  validateGatewayToken,
  generateGatewayToken,
  validatePhone,
  signPayload,
  verifyPayload,
}
