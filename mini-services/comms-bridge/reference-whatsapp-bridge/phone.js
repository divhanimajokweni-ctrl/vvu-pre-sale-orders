import { Client, LocalAuth } from 'whatsapp-web.js'
import qr from 'qr-image'
import { existsSync, readFileSync, writeFileSync } from 'fs'
import { join } from 'path'
import config from './config.js'

const SESSION_FILE = join(config.sessionDir, 'session-data.json')

let client = null
let qrCode = null
let isReady = false
let isAuthenticated = false

// Normalize phone number to WhatsApp format
const normalizePhone = (phone) => {
  // Remove all non-digits
  const digits = phone.replace(/\D/g, '')
  // Add country code prefix if missing (assuming SA +27)
  if (digits.startsWith('27')) {
    return digits
  } else if (digits.length === 9) {
    return '27' + digits
  }
  return digits
}

// Check if sender is allowed
const isAllowedSender = (sender) => {
  const normalized = normalizePhone(sender)
  return config.allowedSenders.some(allowed => 
    normalized === allowed || 
    normalized.endsWith(allowed) ||
    allowed.endsWith(normalized)
  )
}

// Generate QR code as data URL
const getQrCode = () => {
  if (!qrCode) return null
  const pngBuffer = Buffer.from(qrCode, 'utf8')
  return `data:image/png;base64,${pngBuffer.toString('base64')}`
}

// Initialize WhatsApp client
const initClient = async () => {
  if (client) return client

  const authStrategy = new LocalAuth({
    dataPath: config.sessionDir,
  })

  client = new Client({
    authStrategy,
    puppeteer: {
      headless: true,
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    },
  })

  client.on('qr', (qrCodeData) => {
    qrCode = qrCodeData
    isAuthenticated = false
    console.log('[WHATSAPP] QR code generated. Scan it in WhatsApp Linked Devices.')
  })

  client.on('authenticated', () => {
    isAuthenticated = true
    isReady = true
    qrCode = null
    console.log('[WHATSAPP] Authenticated successfully.')
  })

  client.on('auth_failure', (msg) => {
    console.error('[WHATSAPP] Authentication failure:', msg)
    isAuthenticated = false
    isReady = false
  })

  client.on('ready', () => {
    isReady = true
    console.log('[WHATSAPP] Client is ready.')
  })

  client.on('disconnected', (reason) => {
    console.log('[WHATSAPP] Disconnected:', reason)
    isReady = false
    isAuthenticated = false
  })

  client.on('message', async (msg) => {
    // Only process messages from allowed senders
    if (!isAllowedSender(msg.from)) {
      console.log(`[WHATSAPP] Blocked message from unauthorized sender: ${msg.from}`)
      return
    }

    // Forward to event handler
    if (msg.body) {
      const event = {
        type: 'whatsapp_message',
        from: normalizePhone(msg.from),
        body: msg.body,
        timestamp: msg.timestamp,
        id: msg.id._serialized,
      }
      
      // Import events dynamically to avoid circular dependency
      const { emitEvent } = await import('./events.js')
      emitEvent(event)
    }
  })

  try {
    await client.initialize()
    isReady = true
    isAuthenticated = true
    console.log('[WHATSAPP] Client initialized.')
  } catch (err) {
    console.error('[WHATSAPP] Initialization error:', err.message)
    isReady = false
    isAuthenticated = false
  }

  return client
}

// Get the client instance
const getClient = () => {
  if (!client) {
    throw new Error('WhatsApp client not initialized. Call initClient() first.')
  }
  return client
}

// Send message
const sendMessage = async (to, message) => {
  const client = getClient()
  if (!isReady) {
    throw new Error('WhatsApp client is not ready')
  }
  
  const normalizedTo = normalizePhone(to)
  const contact = await client.getContactById(normalizedTo + '@c.us')
  
  if (!contact) {
    throw new Error(`Contact not found: ${to}`)
  }
  
  const chat = await contact.getChat()
  await chat.sendMessage(message)
  
  console.log(`[WHATSAPP] Message sent to ${to}: ${message}`)
}

// Get connection status
const getStatus = () => ({
  isReady,
  isAuthenticated,
  hasQrCode: !!qrCode,
  qrCode: getQrCode(),
})

export {
  initClient,
  getClient,
  getStatus,
  sendMessage,
  isAllowedSender,
  normalizePhone,
}
