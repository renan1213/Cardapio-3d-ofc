import type { Metadata, Viewport } from 'next'
import { notFound, permanentRedirect, redirect } from 'next/navigation'

import { MenuAvailability } from '@/components/menu/menu-availability'
import { MenuComingSoon, MenuUnavailable } from '@/components/menu/menu-status'
import { RestaurantHero } from '@/components/menu/restaurant-hero'
import { buttonVariants } from '@/components/ui/button'
import { getExperiencePath, getMenuPath, parseExternalMenuUrl } from '@/lib/restaurants/links'
import { getPublicRestaurant } from '@/lib/restaurants/queries'
import { isValidSlug } from '@/lib/restaurants/slug'
import { isMenuExperience } from '@/menus/experiences'
import { loadMenu } from '@/menus/registry'

export const dynamic = 'force-dynamic'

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

  const externalMenuUrl = restaurant.isActive ? parseExternalMenuUrl(restaurant.externalMenuUrl) : null
  const Menu = restaurant.isActive && !externalMenuUrl ? await loadMenu(restaurant.slug) : null

  return (
    <div className="flex min-h-dvh flex-col">
      <MenuAvailability menuPath={getMenuPath(restaurant.slug)} isActive={restaurant.isActive} />
      <RestaurantHero restaurant={restaurant} />
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col px-4 pt-8 pb-12">
        {!restaurant.isActive ? (
          <MenuUnavailable />
        ) : externalMenuUrl ? (
          <a href={`${getMenuPath(restaurant.slug)}/abrir`} className={buttonVariants({ size: 'lg' })}>
            Abrir cardápio
          </a>
        ) : Menu ? (
          <Menu restaurant={restaurant} />
        ) : (
          <MenuComingSoon />
        )}
      </main>
    </div>
  )
}
