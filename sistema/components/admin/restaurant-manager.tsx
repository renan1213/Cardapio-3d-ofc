'use client'

import { Plus, Search } from 'lucide-react'
import { useMemo, useState, useSyncExternalStore } from 'react'

import { DeleteRestaurantDialog } from '@/components/admin/delete-restaurant-dialog'
import { QrCodeDialog } from '@/components/admin/qr-code-dialog'
import { RestaurantCard } from '@/components/admin/restaurant-card'
import { RestaurantFormDialog } from '@/components/admin/restaurant-form-dialog'
import { NoRestaurants, NoSearchResults } from '@/components/admin/restaurant-list-states'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { usePublicBaseUrl } from '@/hooks/use-public-base-url'
import { DUE_SOON_DAYS, getPaymentDay, getPaymentStatus, paymentStatusLabels, type PaymentStatus } from '@/lib/restaurants/payment'
import { normalizeForSearch } from '@/lib/restaurants/slug'
import type { Restaurant } from '@/lib/restaurants/types'

const SEARCH_VISIBLE_FROM = 6

type PaymentFilter = 'all' | PaymentStatus

function subscribeToPaymentDay(onChange: () => void) {
  const timer = window.setInterval(onChange, 60_000)
  document.addEventListener('visibilitychange', onChange)
  return () => {
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', onChange)
  }
}

// The restaurant stays in state after closing so the dialog keeps its content while animating out.
type DialogState = { open: boolean; restaurant: Restaurant | null }
const closedDialog: DialogState = { open: false, restaurant: null }

type RestaurantManagerProps = {
  restaurants: Restaurant[]
  productionUrl: string | null
  initialPaymentDay: string
}

export function RestaurantManager({ restaurants, productionUrl, initialPaymentDay }: RestaurantManagerProps) {
  const baseUrl = usePublicBaseUrl(productionUrl)
  const [query, setQuery] = useState('')
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>('all')
  const paymentDay = useSyncExternalStore(subscribeToPaymentDay, getPaymentDay, () => initialPaymentDay)
  const [formDialog, setFormDialog] = useState<DialogState>(closedDialog)
  const [qrDialog, setQrDialog] = useState<DialogState>(closedDialog)
  const [deleteDialog, setDeleteDialog] = useState<DialogState>(closedDialog)

  const visibleRestaurants = useMemo(() => {
    const term = normalizeForSearch(query.trim())
    return restaurants
      .map((restaurant) => ({
        restaurant,
        paymentStatus: getPaymentStatus(restaurant.paymentDueDate, paymentDay),
      }))
      .filter(({ restaurant, paymentStatus }) =>
        (paymentFilter === 'all' || paymentStatus === paymentFilter) &&
        (!term || normalizeForSearch(restaurant.name).includes(term) || restaurant.slug.includes(term)),
      )
  }, [restaurants, query, paymentFilter, paymentDay])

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

      {restaurants.length > 0 && (
        <div className="flex flex-col gap-2 rounded-2xl border bg-card p-3">
          <label htmlFor="restaurant-payment-filter" className="text-sm font-medium">
            Filtrar por vencimento
          </label>
          <select
            id="restaurant-payment-filter"
            value={paymentFilter}
            aria-describedby="restaurant-payment-filter-help"
            onChange={(event) => setPaymentFilter(event.target.value as PaymentFilter)}
            className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm focus-visible:outline-2 focus-visible:outline-ring"
          >
            <option value="all">Todos</option>
            {Object.entries(paymentStatusLabels).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <p id="restaurant-payment-filter-help" className="text-xs text-muted-foreground">
            Perto de vencer inclui hoje e os próximos {DUE_SOON_DAYS} dias.
          </p>
        </div>
      )}

      {restaurants.length === 0 ? (
        <NoRestaurants />
      ) : visibleRestaurants.length === 0 ? (
        <NoSearchResults query={query.trim()} hasPaymentFilter={paymentFilter !== 'all'} />
      ) : (
        <ul className="flex flex-col gap-3">
          {visibleRestaurants.map(({ restaurant, paymentStatus }, index) => (
            <li
              key={restaurant.id}
              className="animate-in fade-in-0 slide-in-from-bottom-2 fill-mode-both duration-300 motion-reduce:animate-none"
              style={{ animationDelay: `${Math.min(index, 8) * 40}ms` }}
            >
              <RestaurantCard
                restaurant={restaurant}
                paymentStatus={paymentStatus}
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
