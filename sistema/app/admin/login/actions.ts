'use server'

import { redirect } from 'next/navigation'

import {
  clearFailedAttempts,
  getClientIp,
  hasTooManyFailedAttempts,
  recordFailedAttempt,
  startSession,
  verifyAdminPassword,
} from '@/lib/auth/session'

export type LoginState = { error: string | null }

export async function login(_previousState: LoginState, formData: FormData): Promise<LoginState> {
  const password = formData.get('password')
  if (typeof password !== 'string' || password.length === 0) {
    return { error: 'Digite a senha de acesso.' }
  }

  const ip = await getClientIp()
  if (await hasTooManyFailedAttempts(ip)) {
    return { error: 'Muitas tentativas seguidas. Aguarde 15 minutos e tente novamente.' }
  }

  if (!verifyAdminPassword(password)) {
    await recordFailedAttempt(ip)
    return { error: 'Senha incorreta.' }
  }

  await clearFailedAttempts(ip)
  await startSession()
  redirect('/admin')
}
