'use client'

import { Button } from '@/components/ui/button'

export default function ErrorPage() {
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-12">
      <section className="w-full max-w-md space-y-4 rounded-2xl bg-card p-6 ring-1 ring-border">
        <h1 className="text-xl font-semibold">Serviço temporariamente indisponível</h1>
        <p className="text-sm text-muted-foreground">
          Não foi possível carregar esta página agora. Tente novamente daqui a pouco.
        </p>
        <Button onClick={() => window.location.reload()}>Tentar novamente</Button>
      </section>
    </main>
  )
}
