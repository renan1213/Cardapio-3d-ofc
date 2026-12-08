'use client'

import { useEffect } from 'react'

import { watchMenuAvailability } from '@/lib/restaurants/availability-client'

export function MenuAvailability({ menuPath }: { menuPath: string }) {
  useEffect(() => watchMenuAvailability(menuPath), [menuPath])
  return null
}
