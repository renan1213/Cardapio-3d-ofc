import { isMenuExperience } from '@/menus/experiences'

import { isHexColor } from './brand'
import { EXTERNAL_MENU, parseExternalMenuUrl } from './links'
import { isValidPaymentDate } from './payment'
import { isValidSlug, slugify } from './slug'

export const NAME_MAX_LENGTH = 80
export const DESCRIPTION_MAX_LENGTH = 160

export type RestaurantInput = {
  name: string
  slug: string
  menuKey: string | null
  externalMenuUrl: string | null
  description: string | null
  paymentDueDate: string | null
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

export function parseRestaurantForm(formData: FormData, publicBaseUrl: string | null): ParseResult {
  const name = readText(formData, 'name').trim().replace(/\s+/g, ' ')
  const slug = slugify(readText(formData, 'slug') || name)
  const menuSource = readText(formData, 'menuKey')
  const external = menuSource === EXTERNAL_MENU
  const menuKey = external ? null : menuSource || null
  const externalMenuUrl = external ? parseExternalMenuUrl(readText(formData, 'externalMenuUrl')) : null
  const description = readText(formData, 'description').trim()
  const paymentDueDateValue = formData.get('paymentDueDate')
  const paymentDueDate = typeof paymentDueDateValue === 'string' ? paymentDueDateValue.trim() || null : null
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

  if (external && !externalMenuUrl) {
    fieldErrors.externalMenuUrl = 'Informe um endereço de cardápio válido.'
  } else if (externalMenuUrl && publicBaseUrl && externalMenuUrl.origin === parseExternalMenuUrl(publicBaseUrl)?.origin) {
    fieldErrors.externalMenuUrl = 'Informe o endereço onde o cardápio foi publicado.'
  }

  if (description.length > DESCRIPTION_MAX_LENGTH) {
    fieldErrors.description = `Use no máximo ${DESCRIPTION_MAX_LENGTH} caracteres.`
  }

  if (
    (paymentDueDateValue !== null && typeof paymentDueDateValue !== 'string') ||
    (paymentDueDate !== null && !isValidPaymentDate(paymentDueDate))
  ) {
    fieldErrors.paymentDueDate = 'Informe uma data de vencimento válida.'
  }

  if (!isHexColor(brandColor)) {
    fieldErrors.brandColor = 'Escolha uma cor para a marca.'
  }

  if (Object.keys(fieldErrors).length > 0) {
    return { ok: false, fieldErrors }
  }

  return {
    ok: true,
    data: {
      name, slug, menuKey, externalMenuUrl: externalMenuUrl?.href ?? null,
      description: description || null, paymentDueDate, brandColor,
    },
  }
}
