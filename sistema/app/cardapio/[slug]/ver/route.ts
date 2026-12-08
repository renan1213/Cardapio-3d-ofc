import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { redirect, unstable_rethrow } from 'next/navigation'

import { getMenuPath } from '@/lib/restaurants/links'
import { getPublicRestaurant } from '@/lib/restaurants/queries'
import { isMenuExperience } from '@/menus/experiences'

export const dynamic = 'force-dynamic'

const htmlHeaders = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'private, no-store',
}

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  try {
    const restaurant = await getPublicRestaurant(slug)

    if (!restaurant?.isActive || !isMenuExperience(restaurant.menuKey)) {
      redirect(getMenuPath(encodeURIComponent(slug)))
    }

    const file = join(process.cwd(), 'generated', 'menus', `${restaurant.menuKey}.html`)
    const html = await readFile(file, 'utf8')
    const canonical = getMenuPath(restaurant.slug)
    const document = html.replace(
      /<link rel="canonical" href="[^"]*">/,
      `<link rel="canonical" href="${canonical}">`,
    )

    return new Response(document, { headers: htmlHeaders })
  } catch (error) {
    unstable_rethrow(error)
    console.error('Falha ao servir o cardápio 3D.', error instanceof Error ? error.name : '')
    return new Response(`<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>Cardápio temporariamente indisponível</title>
</head>
<body>
  <main>
    <h1>Cardápio temporariamente indisponível</h1>
    <p>Tente abrir o link novamente daqui a pouco.</p>
  </main>
</body>
</html>`, {
      status: 503,
      headers: { ...htmlHeaders, 'Retry-After': '30' },
    })
  }
}
