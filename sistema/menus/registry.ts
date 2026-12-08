import type { ComponentType } from 'react'

import type { PublicRestaurant } from '@/lib/restaurants/types'

export type MenuProps = { restaurant: PublicRestaurant }

type MenuModule = { default: ComponentType<MenuProps> }

/**
 * Cardápios publicados, indexados pelo link (slug) do restaurante cadastrado na central.
 *
 * Para publicar um cardápio:
 * 1. Copie `menus/_modelo.tsx` para `menus/<slug>.tsx` e monte o cardápio.
 * 2. Registre a linha abaixo, por exemplo:
 *    'cantina-da-nonna': () => import('./cantina-da-nonna'),
 *
 * Enquanto um restaurante não estiver aqui, a página pública mostra "Cardápio em preparação".
 * Se o link do restaurante for alterado na central, atualize a chave correspondente.
 */
const menus: Record<string, () => Promise<MenuModule>> = {}

export function hasPublishedMenu(slug: string) {
  return Object.hasOwn(menus, slug)
}

export async function loadMenu(slug: string) {
  if (!hasPublishedMenu(slug)) return null
  const menuModule = await menus[slug]()
  return menuModule.default
}
