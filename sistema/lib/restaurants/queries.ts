import 'server-only'

import { eq } from 'drizzle-orm'
import { cache } from 'react'

import { db } from '@/lib/db'
import { restaurants } from '@/lib/db/schema'
import { isMenuExperience } from '@/menus/experiences'
import { hasPublishedMenu } from '@/menus/registry'

import { parseExternalMenuUrl } from './links'
import { isValidSlug } from './slug'
import type { PublicRestaurant, Restaurant } from './types'

export async function listRestaurants(): Promise<Restaurant[]> {
  const rows = await db
    .select({
      id: restaurants.id,
      name: restaurants.name,
      slug: restaurants.slug,
      menuKey: restaurants.menuKey,
      externalMenuUrl: restaurants.externalMenuUrl,
      description: restaurants.description,
      paymentDueDate: restaurants.paymentDueDate,
      brandColor: restaurants.brandColor,
      isActive: restaurants.isActive,
    })
    .from(restaurants)

  return rows
    .map((row) => ({
      ...row,
      hasMenu: isMenuExperience(row.menuKey) || Boolean(parseExternalMenuUrl(row.externalMenuUrl)) || hasPublishedMenu(row.slug),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR', { sensitivity: 'base' }))
}

export const getPublicRestaurant = cache(
  async (slug: string): Promise<PublicRestaurant | null> => {
    if (!isValidSlug(slug)) return null

    const [restaurant] = await db
      .select({
        name: restaurants.name,
        slug: restaurants.slug,
        menuKey: restaurants.menuKey,
        externalMenuUrl: restaurants.externalMenuUrl,
        description: restaurants.description,
        brandColor: restaurants.brandColor,
        isActive: restaurants.isActive,
      })
      .from(restaurants)
      .where(eq(restaurants.slug, slug))
      .limit(1)

    return restaurant ?? null
  },
)

export async function findRestaurantSlugByMenu(menuKey: string) {
  const [restaurant] = await db
    .select({ slug: restaurants.slug })
    .from(restaurants)
    .where(eq(restaurants.menuKey, menuKey))
    .limit(1)

  return restaurant?.slug ?? null
}
