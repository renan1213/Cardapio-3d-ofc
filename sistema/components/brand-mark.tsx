import { UtensilsCrossed } from 'lucide-react'

import { siteConfig } from '@/lib/site'

export function BrandMark() {
  return (
    <span className="flex items-center gap-2.5 text-base font-semibold tracking-tight">
      <span
        aria-hidden="true"
        className="flex size-8 items-center justify-center rounded-lg bg-primary-foreground text-primary"
      >
        <UtensilsCrossed className="size-4" />
      </span>
      {siteConfig.name}
    </span>
  )
}
