import 'server-only'

import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { and, count, eq, gt, lt } from 'drizzle-orm'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { cache } from 'react'

import { db } from '@/lib/db'
import { adminLoginAttempts, adminSessions } from '@/lib/db/schema'

const SESSION_COOKIE = 'admin_session'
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
  path: '/',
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
  return createHmac('sha256', getAdminPassword()).update(token).digest('hex')
}

export function verifyAdminPassword(candidate: string) {
  const expected = createHash('sha256').update(getAdminPassword()).digest()
  const received = createHash('sha256').update(candidate).digest()
  return timingSafeEqual(expected, received)
}

export async function getClientIp() {
  const headerList = await headers()
  return (
    headerList.get('x-real-ip') ??
    headerList.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    'unknown'
  )
}

export async function hasTooManyFailedAttempts(ip: string) {
  const windowStart = new Date(Date.now() - FAILED_ATTEMPTS_WINDOW_MS)
  const [result] = await db
    .select({ total: count() })
    .from(adminLoginAttempts)
    .where(and(eq(adminLoginAttempts.ip, ip), gt(adminLoginAttempts.attemptedAt, windowStart)))

  return (result?.total ?? 0) >= MAX_FAILED_ATTEMPTS
}

export async function recordFailedAttempt(ip: string) {
  await db.insert(adminLoginAttempts).values({ ip })
  await db
    .delete(adminLoginAttempts)
    .where(lt(adminLoginAttempts.attemptedAt, new Date(Date.now() - FAILED_ATTEMPTS_RETENTION_MS)))
}

export async function clearFailedAttempts(ip: string) {
  await db.delete(adminLoginAttempts).where(eq(adminLoginAttempts.ip, ip))
}

export async function startSession() {
  const token = randomBytes(32).toString('base64url')
  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS)

  await db.insert(adminSessions).values({ tokenHash: hashSessionToken(token), expiresAt })
  await db.delete(adminSessions).where(lt(adminSessions.expiresAt, new Date()))

  const cookieStore = await cookies()
  cookieStore.set(SESSION_COOKIE, token, { ...sessionCookieOptions, expires: expiresAt })
}

export const getAdminSession = cache(async () => {
  const cookieStore = await cookies()
  const token = cookieStore.get(SESSION_COOKIE)?.value
  if (!token) return null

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

  if (token) {
    await db.delete(adminSessions).where(eq(adminSessions.tokenHash, hashSessionToken(token)))
  }

  cookieStore.set(SESSION_COOKIE, '', { ...sessionCookieOptions, maxAge: 0 })
}
