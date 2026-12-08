import { getPublicRestaurant } from '@/lib/restaurants/queries'
import { isMenuExperience } from '@/menus/experiences'

export const dynamic = 'force-dynamic'

const headers = { 'Cache-Control': 'private, no-store' }

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params

  try {
    const restaurant = await getPublicRestaurant(slug)
    if (!restaurant) return new Response(null, { status: 404, headers })

    return Response.json({
      isActive: restaurant.isActive,
      hasExperience: isMenuExperience(restaurant.menuKey),
    }, { headers })
  } catch (error) {
    console.error('Falha ao consultar a disponibilidade do cardápio.', error instanceof Error ? error.name : '')
    return new Response(null, { status: 503, headers })
  }
}
