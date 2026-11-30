'use client'

// KARIEGA · shared React Query client singleton (imperative invalidation from
// action modules needs a stable client outside the component tree).

import { QueryClient } from '@tanstack/react-query'

let client: QueryClient | null = null

export function getQueryClient(): QueryClient {
  if (!client) {
    client = new QueryClient({
      defaultOptions: {
        queries: {
          retry: 1,
          refetchOnWindowFocus: false,
          staleTime: 2000,
        },
      },
    })
  }
  return client
}
