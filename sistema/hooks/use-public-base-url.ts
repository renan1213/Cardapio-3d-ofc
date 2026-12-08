'use client'

import { useSyncExternalStore } from 'react'

const subscribe = () => () => {}
const getBrowserOrigin = () => window.location.origin
const getServerOrigin = () => null

/** Base URL for public menu links: the production domain when deployed, otherwise the current origin. */
export function usePublicBaseUrl(productionUrl: string | null) {
  const origin = useSyncExternalStore(subscribe, getBrowserOrigin, getServerOrigin)
  return productionUrl ?? origin
}
