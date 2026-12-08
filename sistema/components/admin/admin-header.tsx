import { LogOut } from 'lucide-react'
import Link from 'next/link'

import { logout } from '@/app/admin/actions'
import { BrandMark } from '@/components/brand-mark'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

type AdminHeaderProps =
  | { section?: 'restaurants'; totalCount: number; activeCount: number }
  | { section: 'finance' }

const adminSections = [
  { id: 'restaurants', href: '/admin', label: 'Restaurantes' },
  { id: 'finance', href: '/admin/financeiro', label: 'Financeiro' },
] as const

function describeCounts(total: number, active: number) {
  if (total === 0) return 'Nenhum restaurante cadastrado ainda'
  const totalLabel = total === 1 ? '1 restaurante' : `${total} restaurantes`
  const activeLabel = active === 1 ? '1 link ativo' : `${active} links ativos`
  return `${totalLabel} · ${activeLabel}`
}

export function AdminHeader(props: AdminHeaderProps) {
  const section = props.section ?? 'restaurants'
  const isFinance = props.section === 'finance'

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
        <nav aria-label="Painel administrativo" className="mx-auto mt-3 flex gap-1 rounded-full bg-primary-foreground/10 p-1">
          {adminSections.map(({ id, href, label }) => (
            <Link
              key={id}
              href={href}
              aria-current={id === section ? 'page' : undefined}
              className={cn(
                'rounded-full px-4 py-1.5 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2',
                id === section ? 'bg-primary-foreground text-primary' : 'hover:bg-primary-foreground/10',
              )}
            >
              {label}
            </Link>
          ))}
        </nav>
        <div className="flex flex-col items-center gap-2 pt-6 text-center">
          <h1 className="text-3xl font-semibold tracking-tight text-balance sm:text-4xl">
            {isFinance ? 'Financeiro' : 'Central de cardápios'}
          </h1>
          <p className="text-primary-foreground/80">
            {isFinance
              ? 'Pagamentos dos restaurantes e divisão dos recebimentos'
              : describeCounts(props.totalCount, props.activeCount)}
          </p>
        </div>
      </div>
    </header>
  )
}
