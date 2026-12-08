import type { Metadata } from 'next'

import { AdminHeader } from '@/components/admin/admin-header'
import { RestaurantManager } from '@/components/admin/restaurant-manager'
import { requireAdmin } from '@/lib/auth/session'
import { getProductionUrl } from '@/lib/public-url'
import { getPaymentDay } from '@/lib/restaurants/payment'
import { listRestaurants } from '@/lib/restaurants/queries'

export const metadata: Metadata = {
  title: 'Central de cardápios',
}

export default async function AdminPage() {
  await requireAdmin()
  const restaurants = await listRestaurants()
  const activeCount = restaurants.filter((restaurant) => restaurant.isActive).length

  return (
    <div className="min-h-dvh">
      <AdminHeader totalCount={restaurants.length} activeCount={activeCount} />
      <main className="mx-auto -mt-7 flex w-full max-w-2xl flex-col gap-4 px-4 pb-16">
        <RestaurantManager
          restaurants={restaurants}
          productionUrl={getProductionUrl()}
          initialPaymentDay={getPaymentDay()}
        />
      </main>
    </div>
  )
}
