import type { Metadata, Viewport } from 'next'
import { notFound, permanentRedirect, redirect } from 'next/navigation'

import { MenuComingSoon, MenuUnavailable } from '@/components/menu/menu-status'
import { RestaurantHero } from '@/components/menu/restaurant-hero'
import { getExperiencePath, getMenuPath } from '@/lib/restaurants/links'
import { getPublicRestaurant } from '@/lib/restaurants/queries'
import { isValidSlug } from '@/lib/restaurants/slug'
import { isMenuExperience } from '@/menus/experiences'
import { loadMenu } from '@/menus/registry'

// Pages are served from cache. Admin actions refresh them immediately via revalidatePath;
// this interval is only a safety net.
export const revalidate = 60

export function generateStaticParams() {
  return []
}

type MenuPageProps = {
  params: Promise<{ slug: string }>
}

export async function generateMetadata({ params }: MenuPageProps): Promise<Metadata> {
  const { slug } = await params
  const restaurant = await getPublicRestaurant(slug)

  if (!restaurant) {
    return { title: 'Cardápio não encontrado', robots: { index: false, follow: false } }
  }

  if (!restaurant.isActive) {
    return {
      title: { absolute: `${restaurant.name} · Cardápio indisponível` },
      robots: { index: false, follow: false },
    }
  }

  return {
    title: { absolute: `${restaurant.name} · Cardápio` },
    description: restaurant.description ?? `Confira o cardápio digital de ${restaurant.name}.`,
  }
}

export async function generateViewport({ params }: MenuPageProps): Promise<Viewport> {
  const { slug } = await params
  const restaurant = await getPublicRestaurant(slug)
  return { themeColor: restaurant?.brandColor ?? '#f4f6fa' }
}

export default async function MenuPage({ params }: MenuPageProps) {
  const { slug } = await params

  const lowercaseSlug = slug.toLowerCase()
  if (lowercaseSlug !== slug && isValidSlug(lowercaseSlug)) {
    permanentRedirect(getMenuPath(lowercaseSlug))
  }

  const restaurant = await getPublicRestaurant(slug)
  if (!restaurant) notFound()

  if (restaurant.isActive && isMenuExperience(restaurant.menuKey)) {
    redirect(getExperiencePath(restaurant.slug))
  }

  const Menu = restaurant.isActive ? await loadMenu(restaurant.slug) : null

  return (
    <div className="flex min-h-dvh flex-col">
      <RestaurantHero restaurant={restaurant} />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-8 pb-12">
        {!restaurant.isActive ? (
          <MenuUnavailable />
        ) : Menu ? (
          <Menu restaurant={restaurant} />
        ) : (
          <MenuComingSoon />
        )}
      </main>
    </div>
  )
}
