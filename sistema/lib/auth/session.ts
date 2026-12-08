import 'server-only'

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { and, count, eq, gt, lt, sql } from 'drizzle-orm'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { cache } from 'react'

import { db } from '@/lib/db'
import { adminLoginAttempts, adminSessions } from '@/lib/db/schema'

const SESSION_COOKIE = '__Secure-cardapio-admin'
const LEGACY_SESSION_COOKIE = 'admin_session'
const SESSION_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/
const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000
const MAX_FAILED_ATTEMPTS = 5
const FAILED_ATTEMPTS_WINDOW_MS = 15 * 60 * 1000
const FAILED_ATTEMPTS_RETENTION_MS = 24 * 60 * 60 * 1000

// The v0 preview renders the app inside a cross-site iframe, where the browser only
// keeps SameSite=None + Secure (partitioned) cookies. Deployed sites use SameSite=Lax.
const isDevelopment = process.env.NODE_ENV === 'development'
const sessionCookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: isDevelopment ? 'none' : 'lax',
  partitioned: isDevelopment,
  path: '/admin',
} as const

function getAdminPassword() {
  const password = process.env.ADMIN_PASSWORD
  if (!password) {
    throw new Error('A variável de ambiente ADMIN_PASSWORD não está configurada.')
  }
  return password
}

// Keyed with the admin password, so changing ADMIN_PASSWORD invalidates every open session.
function hashSessionToken(token: string) {
  return createHmac('sha256', getAdminPassword()).update(`admin-session-v2:${token}`).digest('hex')
}

function verifyAdminPassword(candidate: string) {
  const expected = createHash('sha256').update(getAdminPassword()).digest()
  const received = createHash('sha256').update(candidate).digest()
  return timingSafeEqual(expected, received)
}

async function getClientIp() {
  const headerList = await headers()
  const forwarded = process.env.VERCEL === '1'
    ? headerList.get('x-vercel-forwarded-for')
    : headerList.get('x-real-ip') ?? headerList.get('x-forwarded-for')

  return forwarded?.split(',')[0]?.trim() || 'unknown'
}

export async function isSameOriginAdminAction() {
  const source = (await headers()).get('sec-fetch-site')
  return source === null || source === 'same-origin'
}

export async function authenticateAdmin(password: string) {
  const ip = await getClientIp()
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS)

  const result = await db.transaction(async (transaction) => {
    // Serialize checks and writes from the same address across server instances.
    await transaction.execute(sql`select pg_advisory_xact_lock(hashtextextended(${ip}, 0))`)
    const now = new Date()
    const windowStart = new Date(now.getTime() - FAILED_ATTEMPTS_WINDOW_MS)
    const [attempts] = await transaction
      .select({ total: count() })
      .from(adminLoginAttempts)
      .where(and(eq(adminLoginAttempts.ip, ip), gt(adminLoginAttempts.attemptedAt, windowStart)))

    if ((attempts?.total ?? 0) >= MAX_FAILED_ATTEMPTS) return 'rate-limited'

    if (!verifyAdminPassword(password)) {
      await transaction.insert(adminLoginAttempts).values({ ip, attemptedAt: now })
      await transaction.delete(adminLoginAttempts).where(
        lt(adminLoginAttempts.attemptedAt, new Date(now.getTime() - FAILED_ATTEMPTS_RETENTION_MS)),
      )
      return 'invalid-password'
    }

    await transaction.delete(adminLoginAttempts).where(eq(adminLoginAttempts.ip, ip))
    await transaction.delete(adminSessions).where(lt(adminSessions.expiresAt, now))
    await transaction.insert(adminSessions).values({ tokenHash: hashSessionToken(token), expiresAt })
    return 'signed-in'
  })

  if (result === 'signed-in') {
    const cookieStore = await cookies()
    cookieStore.set(SESSION_COOKIE, token, { ...sessionCookieOptions, expires: expiresAt })
    cookieStore.set(LEGACY_SESSION_COOKIE, '', { ...sessionCookieOptions, path: '/', maxAge: 0 })
  }
  return result
}

export const getAdminSession = cache(async () => {
  const cookieStore = await cookies()
  const token = cookieStore.get(SESSION_COOKIE)?.value
  if (!token || !SESSION_TOKEN_PATTERN.test(token)) return null

  const [session] = await db
    .select({ expiresAt: adminSessions.expiresAt })
    .from(adminSessions)
    .where(
      and(
        eq(adminSessions.tokenHash, hashSessionToken(token)),
        gt(adminSessions.expiresAt, new Date()),
      ),
    )
    .limit(1)

  return session ?? null
})

export async function requireAdmin() {
  const session = await getAdminSession()
  if (!session) redirect('/admin/login')
  return session
}

export async function endSession() {
  const cookieStore = await cookies()
  const token = cookieStore.get(SESSION_COOKIE)?.value

  if (token && SESSION_TOKEN_PATTERN.test(token)) {
    await db.delete(adminSessions).where(eq(adminSessions.tokenHash, hashSessionToken(token)))
  }

  cookieStore.set(SESSION_COOKIE, '', { ...sessionCookieOptions, maxAge: 0 })
}
