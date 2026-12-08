import { LogOut } from 'lucide-react'

import { logout } from '@/app/admin/actions'
import { BrandMark } from '@/components/brand-mark'
import { Button } from '@/components/ui/button'

type AdminHeaderProps = {
  totalCount: number
  activeCount: number
}

function describeCounts(total: number, active: number) {
  if (total === 0) return 'Nenhum restaurante cadastrado ainda'
  const totalLabel = total === 1 ? '1 restaurante' : `${total} restaurantes`
  const activeLabel = active === 1 ? '1 link ativo' : `${active} links ativos`
  return `${totalLabel} · ${activeLabel}`
}

export function AdminHeader({ totalCount, activeCount }: AdminHeaderProps) {
  return (
    <header className="bg-primary text-primary-foreground">
      <div className="mx-auto flex w-full max-w-2xl flex-col px-4 pb-16">
        <div className="flex h-16 items-center justify-between gap-4">
          <BrandMark />
          <form action={logout}>
            <Button
              type="submit"
              variant="ghost"
              className="text-primary-foreground hover:bg-primary-foreground/10 hover:text-primary-foreground"
            >
              <LogOut data-icon="inline-start" />
              Sair
            </Button>
          </form>
        </div>
        <div className="flex flex-col items-center gap-2 pt-8 text-center">
          <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            Central de cardápios
          </h1>
          <p className="text-primary-foreground/80">{describeCounts(totalCount, activeCount)}</p>
        </div>
      </div>
    </header>
  )
}
