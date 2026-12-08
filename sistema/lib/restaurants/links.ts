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
