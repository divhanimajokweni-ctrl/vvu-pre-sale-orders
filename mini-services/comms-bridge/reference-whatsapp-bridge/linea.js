import axios from 'axios'
import crypto from 'crypto'
import config from './config.js'
import { emitEvent } from './events.js'

// Linea API base URL
const LINEA_API_URL = 'https://api.linea.build'

// Anchor a hash on Linea
const anchorOnLinea = async (hash, metadata = {}) => {
  if (!config.lineaApiKey || !config.lineaApiSecret) {
    console.log('[LINEA] API credentials not configured. Skipping anchor.')
    return null
  }

  try {
    const payload = {
      hash,
      metadata,
      timestamp: new Date().toISOString(),
    }

    // Sign the payload
    const signature = crypto
      .createHmac('sha256', config.lineaApiSecret)
      .update(JSON.stringify(payload))
      .digest('hex')

    const response = await axios.post(
      `${LINEA_API_URL}/v1/anchor`,
      payload,
      {
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': config.lineaApiKey,
          'X-Signature': signature,
        },
        timeout: 10000,
      }
    )

    console.log('[LINEA] Anchor successful:', response.data.txHash)
    return response.data
  } catch (err) {
    console.error('[LINEA] Anchor failed:', err.message)
    return null
  }
}

// Handle WhatsApp events for Linea anchoring
const handleLineaEvent = async (event) => {
  // Create a hash of the event
  const eventHash = crypto
    .createHash('sha256')
    .update(JSON.stringify(event))
    .digest('hex')

  // Anchor the hash
  const anchorResult = await anchorOnLinea(eventHash, {
    source: 'whatsapp',
    from: event.from,
    type: 'message',
  })

  if (anchorResult) {
    // Emit anchor confirmation event
    emitEvent({
      type: 'linea_anchor',
      originalEvent: event,
      txHash: anchorResult.txHash,
      blockNumber: anchorResult.blockNumber,
    })
  }
}

// Initialize Linea adapter
const initLinea = () => {
  if (config.lineaApiKey && config.lineaApiSecret) {
    console.log('[LINEA] Adapter initialized')
  } else {
    console.log('[LINEA] API credentials not configured')
  }
}

// Register with event system
const registerLinea = () => {
  import('./events.js').then(({ on }) => {
    on(handleLineaEvent)
  })
}

export {
  anchorOnLinea,
  handleLineaEvent,
  initLinea,
  registerLinea,
}
