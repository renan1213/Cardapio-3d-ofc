import { Lock } from 'lucide-react'
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'

import { LoginForm } from '@/components/admin/login-form'
import { BrandMark } from '@/components/brand-mark'
import { getAdminSession } from '@/lib/auth/session'

export const metadata: Metadata = {
  title: 'Entrar',
}

export default async function LoginPage() {
  if (await getAdminSession()) redirect('/admin')

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="bg-primary pb-28 text-primary-foreground">
        <div className="mx-auto flex h-16 w-full max-w-md items-center px-4">
          <BrandMark />
        </div>
      </header>
      <main className="mx-auto -mt-20 flex w-full max-w-md flex-col gap-5 px-4 pb-16">
        <section
          aria-labelledby="login-title"
          className="flex flex-col gap-6 rounded-2xl bg-card p-6 shadow-lg ring-1 ring-border sm:p-8"
        >
          <div className="flex flex-col gap-1.5">
            <h1 id="login-title" className="text-2xl font-semibold tracking-tight text-balance">
              Central administrativa
            </h1>
            <p className="leading-relaxed text-muted-foreground">
              Digite a senha da equipe para gerenciar os restaurantes.
            </p>
          </div>
          <LoginForm />
        </section>
        <p className="flex items-center justify-center gap-1.5 text-sm text-muted-foreground">
          <Lock aria-hidden="true" className="size-3.5" />
          Acesso restrito à equipe
        </p>
      </main>
    </div>
  )
}
