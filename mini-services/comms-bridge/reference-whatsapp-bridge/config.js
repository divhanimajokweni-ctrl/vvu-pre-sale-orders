import dotenv from 'dotenv'
import { existsSync, mkdirSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))

dotenv.config({ path: join(__dirname, '.env') })

const required = (name, defaultValue = null) => {
  const value = process.env[name]
  if (value === undefined && defaultValue === null) {
    throw new Error(`Missing required environment variable: ${name}`)
  }
  return value || defaultValue
}

const parseList = (value, separator = ',') => {
  if (!value) return []
  return value.split(separator).map(s => s.trim()).filter(Boolean)
}

// Validate phone number format (digits only, no +)
const validatePhone = (phone) => {
  const cleaned = phone.replace(/\D/g, '')
  if (cleaned.length < 8) throw new Error(`Invalid phone number: ${phone}`)
  return cleaned
}

const config = {
  port: parseInt(required('PORT', '3000')),
  allowedSenders: parseList(required('ALLOWED_SENDERS', '')).map(validatePhone),
  slackWebhookUrl: process.env.SLACK_WEBHOOK_URL || null,
  lineaApiKey: process.env.LINEA_API_KEY || null,
  lineaApiSecret: process.env.LINEA_API_SECRET || null,
  rateLimitMax: parseInt(required('RATE_LIMIT_MAX', '60')),
  sessionDir: required('SESSION_DIR', join(__dirname, 'sessions')),
}

// Ensure session directory exists
if (!existsSync(config.sessionDir)) {
  mkdirSync(config.sessionDir, { recursive: true })
}

// Validate at least one allowed sender
if (config.allowedSenders.length === 0) {
  console.warn('WARNING: No ALLOWED_SENDERS configured. All messages will be rejected.')
}

export default config
