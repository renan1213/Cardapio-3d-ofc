const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
]

/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingIncludes: {
    '/cardapio/*/ver': ['./generated/menus/*.html'],
  },
  images: {
    unoptimized: true,
  },
  async redirects() {
    if (process.env.LEGACY_BRASA_ROOT !== '1') return []
    return ['/r/:slug', '/qr', '/qr.html'].map((source) => ({
      source, destination: '/', permanent: false,
    }))
  },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      {
        source: '/cardapio/:slug/ver',
        headers: [{
          key: 'Permissions-Policy',
          value: 'camera=(self), microphone=(), geolocation=()',
        }],
      },
      {
        source: '/experiencias/:key/assets/:file*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
      {
        source: '/admin/:path*',
        headers: [
          { key: 'Cache-Control', value: 'private, no-store' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'none'; form-action 'self'" },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
    ]
  },
}

export default nextConfig
