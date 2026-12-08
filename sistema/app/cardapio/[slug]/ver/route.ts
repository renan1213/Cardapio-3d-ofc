import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { redirect } from 'next/navigation'

import { getMenuPath } from '@/lib/restaurants/links'
import { getPublicRestaurant } from '@/lib/restaurants/queries'
import { isMenuExperience } from '@/menus/experiences'

export const dynamic = 'force-dynamic'

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const restaurant = await getPublicRestaurant(slug)

  if (!restaurant?.isActive || !isMenuExperience(restaurant.menuKey)) {
    redirect(getMenuPath(encodeURIComponent(slug)))
  }

  const file = join(process.cwd(), 'generated', 'menus', `${restaurant.menuKey}.html`)
  const html = await readFile(file, 'utf8')
  const canonical = getMenuPath(restaurant.slug)
  const document = html.replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${canonical}">`)

  return new Response(document, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
    },
  })
}
