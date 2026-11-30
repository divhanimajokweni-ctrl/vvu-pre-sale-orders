import express from 'express'
import cors from 'cors'
import { initClient, getStatus, sendMessage } from './phone.js'
import { initSlack, registerSlack } from './slack.js'
import { initLinea, registerLinea } from './linea.js'
import { checkRateLimit } from './ratelimit.js'
import { validateGatewayToken, GATEWAY_TOKEN } from './auth.js'
import config from './config.js'

const app = express()
const PORT = config.port

// Middleware
app.use(cors())
app.use(express.json())

// Health check
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() })
})

// Get WhatsApp status (QR code, authentication state)
app.get('/status', (req, res) => {
  const status = getStatus()
  res.json(status)
})

// Send message (admin only)
app.post('/send', async (req, res) => {
  try {
    const { token, to, message } = req.body
    
    if (!validateGatewayToken(token)) {
      return res.status(401).json({ error: 'Invalid gateway token' })
    }
    
    if (!to || !message) {
      return res.status(400).json({ error: 'Missing to or message' })
    }
    
    if (!checkRateLimit('send')) {
      return res.status(429).json({ error: 'Rate limit exceeded' })
    }
    
    await sendMessage(to, message)
    res.json({ success: true })
  } catch (err) {
    console.error('[SEND] Error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// Webhook for receiving messages (from handler)
app.post('/webhook', async (req, res) => {
  try {
    const { token, event } = req.body
    
    if (!validateGatewayToken(token)) {
      return res.status(401).json({ error: 'Invalid gateway token' })
    }
    
    if (!event) {
      return res.status(400).json({ error: 'Missing event' })
    }
    
    // Forward to event system
    const { emitEvent } = await import('./events.js')
    emitEvent(event)
    
    res.json({ success: true })
  } catch (err) {
    console.error('[WEBHOOK] Error:', err.message)
    res.status(500).json({ error: err.message })
  }
})

// Get gateway token (for handler configuration)
app.get('/token', (req, res) => {
  res.json({ token: GATEWAY_TOKEN })
})

// Initialize everything
const init = async () => {
  // Initialize WhatsApp client
  await initClient()
  
  // Initialize adapters
  initSlack()
  initLinea()
  
  // Register adapters with event system
  registerSlack()
  registerLinea()
  
  // Start server
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[SERVER] WhatsApp Bridge running on port ${PORT}`)
    console.log(`[SERVER] Gateway token endpoint: GET /token`)
    console.log(`[SERVER] Status endpoint: GET /status`)
    console.log(`[SERVER] Webhook endpoint: POST /webhook`)
    console.log(`[SERVER] Send endpoint: POST /send`)
  })
}

// Start
init().catch(err => {
  console.error('[FATAL] Initialization error:', err)
  process.exit(1)
})

export default app
