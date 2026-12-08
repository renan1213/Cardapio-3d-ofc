import { isMenuExperience } from '@/menus/experiences'

import { isHexColor } from './brand'
import { isValidSlug, slugify } from './slug'

export const NAME_MAX_LENGTH = 80
export const DESCRIPTION_MAX_LENGTH = 160

export type RestaurantInput = {
  name: string
  slug: string
  menuKey: string | null
  description: string | null
  brandColor: string
}

export type RestaurantFieldErrors = Partial<Record<keyof RestaurantInput, string>>

type ParseResult =
  | { ok: true; data: RestaurantInput }
  | { ok: false; fieldErrors: RestaurantFieldErrors }

function readText(formData: FormData, key: string) {
  const value = formData.get(key)
  return typeof value === 'string' ? value : ''
}

export function parseRestaurantForm(formData: FormData): ParseResult {
  const name = readText(formData, 'name').trim().replace(/\s+/g, ' ')
  const slug = slugify(readText(formData, 'slug') || name)
  const menuKey = readText(formData, 'menuKey') || null
  const description = readText(formData, 'description').trim()
  const brandColor = readText(formData, 'brandColor').trim().toLowerCase()

  const fieldErrors: RestaurantFieldErrors = {}

  if (name.length < 2) {
    fieldErrors.name = 'Informe um nome com pelo menos 2 caracteres.'
  } else if (name.length > NAME_MAX_LENGTH) {
    fieldErrors.name = `Use no máximo ${NAME_MAX_LENGTH} caracteres.`
  }

  if (!isValidSlug(slug)) {
    fieldErrors.slug = 'Use pelo menos 2 caracteres: letras minúsculas, números e hífens.'
  }

  if (menuKey !== null && !isMenuExperience(menuKey)) {
    fieldErrors.menuKey = 'Escolha um cardápio da lista.'
  }

  if (description.length > DESCRIPTION_MAX_LENGTH) {
    fieldErrors.description = `Use no máximo ${DESCRIPTION_MAX_LENGTH} caracteres.`
  }

  if (!isHexColor(brandColor)) {
    fieldErrors.brandColor = 'Escolha uma cor para a marca.'
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors }
  }

  return { ok: true, data: { name, slug, menuKey, description: description || null, brandColor } }
}
