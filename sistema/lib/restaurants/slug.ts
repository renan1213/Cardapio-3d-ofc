export const SLUG_MIN_LENGTH = 2
export const SLUG_MAX_LENGTH = 60

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

function stripAccents(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
}

export function normalizeForSearch(value: string) {
  return stripAccents(value).toLowerCase()
}

/** "Cantina da Nonna & Filhos" -> "cantina-da-nonna-e-filhos" */
export function slugify(value: string) {
  return stripAccents(value)
    .toLowerCase()
    .replace(/&/g, ' e ')
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/^-+|-+$/g, '')
}

/** Cleans the slug while the user types, keeping a trailing hyphen so typing can continue. */
export function sanitizeSlugInput(value: string) {
  return stripAccents(value)
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9-]/g, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-+/, '')
    .slice(0, SLUG_MAX_LENGTH)
}

export function isValidSlug(value: string) {
  return (
    value.length >= SLUG_MIN_LENGTH && value.length <= SLUG_MAX_LENGTH && SLUG_PATTERN.test(value)
  )
}
