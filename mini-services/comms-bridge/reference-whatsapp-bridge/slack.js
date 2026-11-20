import axios from 'axios'
import config from './config.js'
import { emitEvent } from './events.js'

// Send message to Slack webhook
const sendToSlack = async (event) => {
  if (!config.slackWebhookUrl) {
    console.log('[SLACK] No webhook URL configured. Skipping.')
    return
  }

  try {
    const payload = {
      text: `WhatsApp Message from ${event.from}`,
      blocks: [
        {
          type: 'section',
          text: {
            type: 'mrkdwn',
            text: `*From:* ${event.from}\n*Message:* ${event.body}`,
          },
        },
        {
          type: 'context',
          elements: [
            {
              type: 'mrkdwn',
              text: `Timestamp: ${event.timestamp || new Date().toISOString()}`,
            },
          ],
        },
      ],
    }

    await axios.post(config.slackWebhookUrl, payload, {
      headers: { 'Content-Type': 'application/json' },
      timeout: 5000,
    })

    console.log('[SLACK] Message sent successfully')
  } catch (err) {
    console.error('[SLACK] Error sending message:', err.message)
  }
}

// Initialize Slack adapter
const initSlack = () => {
  if (config.slackWebhookUrl) {
    console.log('[SLACK] Adapter initialized with webhook')
  }
}

// Register with event system
const registerSlack = () => {
  import('./events.js').then(({ on }) => {
    on(sendToSlack)
  })
}

export {
  sendToSlack,
  initSlack,
  registerSlack,
}
