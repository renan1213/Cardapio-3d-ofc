'use server'

import { redirect } from 'next/navigation'

import { authenticateAdmin, isSameOriginAdminAction } from '@/lib/auth/session'

export type LoginState = { error: string | null }

export async function login(_previousState: LoginState, formData: FormData): Promise<LoginState> {
  if (!(await isSameOriginAdminAction())) {
    return { error: 'Abra o painel diretamente para entrar.' }
  }

  const password = formData.get('password')
  if (typeof password !== 'string' || password.length === 0) {
    return { error: 'Digite a senha de acesso.' }
  }

  try {
    const result = await authenticateAdmin(password)
    if (result === 'rate-limited') {
      return { error: 'Muitas tentativas seguidas. Aguarde 15 minutos e tente novamente.' }
    }
    if (result === 'invalid-password') return { error: 'Senha incorreta.' }
  } catch (error) {
    console.error('Falha ao iniciar uma sessão administrativa.', error instanceof Error ? error.name : '')
    return { error: 'O painel está temporariamente indisponível. Tente entrar daqui a pouco.' }
  }

  redirect('/admin')
}
