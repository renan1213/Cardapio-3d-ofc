import 'server-only'

/**
 * Domain used in copied links and QR Codes once deployed, so codes generated from any
 * deployment always point to the live site. Returns null in development, where the
 * browser's own origin is used instead.
 */
export function getProductionUrl(): string | null {
  if (process.env.NODE_ENV !== 'production') return null

  const siteUrl = process.env.SITE_URL?.trim().replace(/\/+$/, '')
  if (siteUrl) return siteUrl

  const vercelDomain = process.env.VERCEL_PROJECT_PRODUCTION_URL
  return vercelDomain ? `https://${vercelDomain}` : null
}
