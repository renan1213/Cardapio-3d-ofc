import { getMenuPath, parseExternalMenuUrl } from '@/lib/restaurants/links'
import { getPublicRestaurant } from '@/lib/restaurants/queries'

export const dynamic = 'force-dynamic'

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  let location = getMenuPath(encodeURIComponent(slug))

  try {
    const restaurant = await getPublicRestaurant(slug)
    const external = restaurant?.isActive ? parseExternalMenuUrl(restaurant.externalMenuUrl) : null
    if (external && external.origin !== new URL(request.url).origin) location = external.href
  } catch (error) {
    console.error('Falha ao consultar o link do cardápio.', error instanceof Error ? error.name : '')
  }

  return new Response(null, {
    status: 307,
    headers: { Location: location, 'Cache-Control': 'private, no-store' },
  })
}
