'use client'

import { Plus, Search } from 'lucide-react'
import { useMemo, useState } from 'react'

import { DeleteRestaurantDialog } from '@/components/admin/delete-restaurant-dialog'
import { QrCodeDialog } from '@/components/admin/qr-code-dialog'
import { RestaurantCard } from '@/components/admin/restaurant-card'
import { RestaurantFormDialog } from '@/components/admin/restaurant-form-dialog'
import { NoRestaurants, NoSearchResults } from '@/components/admin/restaurant-list-states'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { usePublicBaseUrl } from '@/hooks/use-public-base-url'
import { normalizeForSearch } from '@/lib/restaurants/slug'
import type { Restaurant } from '@/lib/restaurants/types'

const SEARCH_VISIBLE_FROM = 6

// The restaurant stays in state after closing so the dialog keeps its content while animating out.
type DialogState = { open: boolean; restaurant: Restaurant | null }
const closedDialog: DialogState = { open: false, restaurant: null }

type RestaurantManagerProps = {
  restaurants: Restaurant[]
  productionUrl: string | null
}

export function RestaurantManager({ restaurants, productionUrl }: RestaurantManagerProps) {
  const baseUrl = usePublicBaseUrl(productionUrl)
  const [query, setQuery] = useState('')
  const [formDialog, setFormDialog] = useState<DialogState>(closedDialog)
  const [qrDialog, setQrDialog] = useState<DialogState>(closedDialog)
  const [deleteDialog, setDeleteDialog] = useState<DialogState>(closedDialog)

  const visibleRestaurants = useMemo(() => {
    const term = normalizeForSearch(query.trim())
    if (!term) return restaurants
    return restaurants.filter(
      (restaurant) =>
        normalizeForSearch(restaurant.name).includes(term) || restaurant.slug.includes(term),
    )
  }, [restaurants, query])

  const withLatestData = (restaurant: Restaurant | null) =>
    restaurant ? (restaurants.find((item) => item.id === restaurant.id) ?? restaurant) : null

  const formRestaurant = withLatestData(formDialog.restaurant)
  const qrRestaurant = withLatestData(qrDialog.restaurant)
  const restaurantToDelete = withLatestData(deleteDialog.restaurant)

  return (
    <>
      <Button
        onClick={() => setFormDialog({ open: true, restaurant: null })}
        className="h-14 w-full rounded-full bg-card text-base text-primary shadow-lg ring-1 ring-border hover:bg-secondary hover:text-primary"
      >
        <Plus data-icon="inline-start" />
        Adicionar restaurante
      </Button>

      {restaurants.length >= SEARCH_VISIBLE_FROM && (
        <InputGroup className="h-11 rounded-full bg-card">
          <InputGroupAddon className="pl-4">
            <Search />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar por nome ou link"
            aria-label="Buscar restaurante"
          />
        </InputGroup>
      )}

      {restaurants.length === 0 ? (
        <NoRestaurants />
      ) : visibleRestaurants.length === 0 ? (
        <NoSearchResults query={query.trim()} />
      ) : (
        <ul className="flex flex-col gap-3">
          {visibleRestaurants.map((restaurant, index) => (
            <li
              key={restaurant.id}
              className="animate-in fade-in-0 slide-in-from-bottom-2 fill-mode-both duration-300 motion-reduce:animate-none"
              style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
            >
              <RestaurantCard
                restaurant={restaurant}
                baseUrl={baseUrl}
                onEdit={() => setFormDialog({ open: true, restaurant })}
                onShowQrCode={() => setQrDialog({ open: true, restaurant })}
              />
            </li>
          ))}
        </ul>
      )}

      <RestaurantFormDialog
        open={formDialog.open}
        onOpenChange={(open) => setFormDialog((current) => ({ ...current, open }))}
        restaurant={formRestaurant}
        baseUrl={baseUrl}
        onRequestDelete={(restaurant) => {
          setFormDialog((current) => ({ ...current, open: false }))
          setDeleteDialog({ open: true, restaurant })
        }}
      />

      {qrRestaurant && baseUrl && (
        <QrCodeDialog
          open={qrDialog.open}
          onOpenChange={(open) => setQrDialog((current) => ({ ...current, open }))}
          restaurant={qrRestaurant}
          baseUrl={baseUrl}
        />
      )}

      {restaurantToDelete && (
        <DeleteRestaurantDialog
          open={deleteDialog.open}
          onOpenChange={(open) => setDeleteDialog((current) => ({ ...current, open }))}
          restaurant={restaurantToDelete}
        />
      )}
    </>
  )
}
