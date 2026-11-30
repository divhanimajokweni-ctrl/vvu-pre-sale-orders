import { existsSync, readdirSync, readFileSync, writeFileSync, unlinkSync } from 'fs'
import { join } from 'path'
import { fileURLToPath } from 'url'
import config from './config.js'

const __dirname = dirname(fileURLToPath(import.meta.url))

// Workspace for storing conversation state
const WORKSPACE_DIR = join(config.sessionDir, 'workspace')

// Ensure workspace directory exists
if (!existsSync(WORKSPACE_DIR)) {
  mkdirSync(WORKSPACE_DIR, { recursive: true })
}

// Get conversation file path
const getConvPath = (phone) => {
  const normalized = phone.replace(/\D/g, '')
  return join(WORKSPACE_DIR, `${normalized}.json`)
}

// Save conversation state
const saveConversation = (phone, state) => {
  const path = getConvPath(phone)
  writeFileSync(path, JSON.stringify(state, null, 2))
}

// Load conversation state
const loadConversation = (phone) => {
  const path = getConvPath(phone)
  if (!existsSync(path)) {
    return { messages: [], metadata: {} }
  }
  try {
    return JSON.parse(readFileSync(path, 'utf8'))
  } catch {
    return { messages: [], metadata: {} }
  }
}

// Append message to conversation
const appendMessage = (phone, message, direction = 'in') => {
  const conv = loadConversation(phone)
  conv.messages.push({
    ...message,
    timestamp: new Date().toISOString(),
    direction,
  })
  saveConversation(phone, conv)
  return conv
}

// Delete conversation
const deleteConversation = (phone) => {
  const path = getConvPath(phone)
  if (existsSync(path)) {
    unlinkSync(path)
    return true
  }
  return false
}

// List all conversations
const listConversations = () => {
  if (!existsSync(WORKSPACE_DIR)) return []
  return readdirSync(WORKSPACE_DIR)
    .filter(f => f.endsWith('.json'))
    .map(f => f.replace('.json', ''))
}

// Clear all conversations
const clearAllConversations = () => {
  if (existsSync(WORKSPACE_DIR)) {
    readdirSync(WORKSPACE_DIR)
      .forEach(f => {
        const path = join(WORKSPACE_DIR, f)
        if (existsSync(path)) unlinkSync(path)
      })
  }
}

export {
  saveConversation,
  loadConversation,
  appendMessage,
  deleteConversation,
  listConversations,
  clearAllConversations,
  WORKSPACE_DIR,
}
