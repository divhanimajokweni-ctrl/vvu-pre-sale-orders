import crypto from 'crypto'
import config from './config.js'

// In-memory event queue for fan-out
const eventQueue = []
const handlers = []

// Sign an event with HMAC-SHA256
const signEvent = (event, secret) => {
  const payload = JSON.stringify(event)
  const hmac = crypto.createHmac('sha256', secret || config.lineaApiSecret || 'default-secret')
  hmac.update(payload)
  return {
    ...event,
    signature: hmac.digest('hex'),
    signed_at: new Date().toISOString(),
  }
}

// Emit an event to all handlers
const emitEvent = (event) => {
  const signedEvent = signEvent(event)
  eventQueue.push(signedEvent)
  
  // Process queue sequentially
  handlers.forEach(handler => {
    try {
      handler(signedEvent)
    } catch (err) {
      console.error('[EVENTS] Handler error:', err.message)
    }
  })
}

// Register a handler
const on = (handler) => {
  handlers.push(handler)
}

// Remove a handler
const off = (handler) => {
  const index = handlers.indexOf(handler)
  if (index > -1) {
    handlers.splice(index, 1)
  }
}

// Get event queue for debugging
const getQueue = () => [...eventQueue]

// Clear event queue
const clearQueue = () => {
  eventQueue.length = 0
}

export {
  emitEvent,
  on,
  off,
  getQueue,
  clearQueue,
  signEvent,
}
