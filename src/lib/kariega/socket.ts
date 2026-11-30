'use client'

// KARIEGA · socket.io client — engine realtime stream
// The path is ALWAYS '/' with XTransformPort in the query (gateway pattern).

import { io, type Socket } from 'socket.io-client'

let socket: Socket | null = null

export function getEngineSocket(): Socket {
  if (socket) return socket
  socket = io('/?XTransformPort=3011', {
    transports: ['websocket', 'polling'],
    forceNew: true,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    timeout: 10000,
  })
  return socket
}

export function disconnectEngineSocket() {
  socket?.disconnect()
  socket = null
}
