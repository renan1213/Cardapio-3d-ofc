export const MENU_BASE_PATH = '/cardapio'

export function getMenuPath(slug: string) {
  return `${MENU_BASE_PATH}/${slug}`
}

export function getMenuUrl(baseUrl: string, slug: string) {
  return `${baseUrl.replace(/\/+$/, '')}${getMenuPath(slug)}`
}

export function getExperiencePath(slug: string) {
  return `${getMenuPath(slug)}/ver`
}

export const EXTERNAL_MENU = 'external'

export function parseExternalMenuUrl(value: string | null): URL | null {
  const link = value?.trim()
  if (!link || link.length > 2048 || /[\u0000-\u001f\u007f]/.test(link)) return null

  try {
    const target = new URL(/^[a-z][a-z0-9+.-]*:/i.test(link) ? link : `https://${link}`)
    if (target.protocol !== 'https:' && target.protocol !== 'http:') return null
    if (target.username || target.password || target.href.length > 2048) return null
    return target
  } catch {
    return null
  }
}
