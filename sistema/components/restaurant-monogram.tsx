import { getInitials, prefersLightText } from '@/lib/restaurants/brand'
import { cn } from '@/lib/utils'

const sizeClasses = {
  sm: 'size-10 text-sm',
  md: 'size-12 text-base',
  lg: 'size-24 text-3xl',
} as const

type RestaurantMonogramProps = {
  name: string
  brandColor: string
  size?: keyof typeof sizeClasses
  className?: string
}

export function RestaurantMonogram({
  name,
  brandColor,
  size = 'md',
  className,
}: RestaurantMonogramProps) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full font-semibold tracking-tight select-none transition-[opacity,filter]',
        prefersLightText(brandColor) ? 'text-primary-foreground' : 'text-foreground',
        sizeClasses[size],
        className,
      )}
      style={{ backgroundColor: brandColor }}
    >
      {getInitials(name)}
    </span>
  )
}
