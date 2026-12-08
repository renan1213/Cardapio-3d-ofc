import { redirect } from 'next/navigation'

import { getMenuPath } from '@/lib/restaurants/links'
import { findRestaurantSlugByMenu } from '@/lib/restaurants/queries'

export const dynamic = 'force-dynamic'

export default async function HomePage() {
  if (process.env.LEGACY_BRASA_ROOT === '1') {
    const slug = await findRestaurantSlugByMenu('brasa-burger')
    redirect(getMenuPath(slug ?? 'brasa-burger'))
  }

  redirect('/admin')
}
