import { RestaurantMonogram } from '@/components/restaurant-monogram'
import type { PublicRestaurant } from '@/lib/restaurants/types'

export function RestaurantHero({ restaurant }: { restaurant: PublicRestaurant }) {
  return (
    <header className="flex flex-col items-center">
      <div
        aria-hidden="true"
        className="h-32 w-full sm:h-40"
        style={{ backgroundColor: restaurant.brandColor }}
      />
      <div className="flex w-full max-w-md flex-col items-center gap-3 px-6 text-center">
        <RestaurantMonogram
          name={restaurant.name}
          brandColor={restaurant.brandColor}
          size="lg"
          className="-mt-12 ring-4 ring-background"
        />
        <h1 className="text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          {restaurant.name}
        </h1>
        {restaurant.description && (
          <p className="leading-relaxed text-pretty text-muted-foreground">
            {restaurant.description}
          </p>
        )}
      </div>
    </header>
  )
}
