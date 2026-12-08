'use client'

import { useEffect } from 'react'

import { watchMenuAvailability } from '@/lib/restaurants/availability-client'

export function MenuAvailability({ menuPath, isActive }: { menuPath: string; isActive: boolean }) {
  useEffect(() => watchMenuAvailability(menuPath, { isActive }), [menuPath, isActive])
  return null
}
