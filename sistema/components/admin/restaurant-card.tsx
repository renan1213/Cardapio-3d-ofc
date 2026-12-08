'use client'

import { Copy, ExternalLink, Pencil, QrCode } from 'lucide-react'
import { useTransition } from 'react'
import { toast } from 'sonner'

import { setRestaurantActive } from '@/app/admin/actions'
import { RestaurantMonogram } from '@/components/restaurant-monogram'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Switch } from '@/components/ui/switch'
import { copyToClipboard } from '@/lib/copy-to-clipboard'
import { getMenuPath, getMenuUrl } from '@/lib/restaurants/links'
import { formatPaymentDate, paymentStatusLabels, type PaymentStatus } from '@/lib/restaurants/payment'
import type { Restaurant } from '@/lib/restaurants/types'
import { cn } from '@/lib/utils'

const actionClassName =
  'h-auto flex-col gap-1 rounded-none px-1 py-3 text-xs text-muted-foreground has-data-[icon=inline-start]:px-1 hover:text-foreground focus-visible:ring-inset sm:flex-row sm:gap-2 sm:text-sm'

type RestaurantCardProps = {
  restaurant: Restaurant
  paymentStatus: PaymentStatus
  baseUrl: string | null
  onEdit: () => void
  onShowQrCode: () => void
}

export function RestaurantCard({ restaurant, paymentStatus, baseUrl, onEdit, onShowQrCode }: RestaurantCardProps) {
  const { isActive, paymentDueDate } = restaurant
  const [isPending, startTransition] = useTransition()
  const menuPath = getMenuPath(restaurant.slug)
  const menuUrl = baseUrl ? getMenuUrl(baseUrl, restaurant.slug) : menuPath
  const switchId = `restaurant-active-${restaurant.id}`

  function handleActiveChange(nextActive: boolean) {
    startTransition(async () => {
      const result = await setRestaurantActive(restaurant.id, nextActive)
      if (!result) return
      if (result.ok) {
        if (typeof BroadcastChannel !== 'undefined') {
          const channel = new BroadcastChannel(`cardapio:${menuPath}`)
          channel.postMessage(nextActive)
          channel.close()
        }
        toast.success(nextActive ? 'Link ativado' : 'Link desativado', {
          description: restaurant.name,
        })
      } else {
        toast.error(result.error ?? 'Não foi possível alterar o status do link.')
      }
    })
  }

  async function handleCopyLink() {
    if (!baseUrl) return
    if (await copyToClipboard(menuUrl)) {
      toast.success('Link copiado', { description: menuUrl })
    } else {
      toast.error('Não foi possível copiar o link.')
    }
  }

  return (
    <article className="overflow-hidden rounded-2xl bg-card shadow-xs ring-1 ring-border transition-shadow hover:shadow-md">
      <div className="flex items-center gap-4 p-4">
        <RestaurantMonogram
          name={restaurant.name}
          brandColor={restaurant.brandColor}
          className={cn(!isActive && 'opacity-40 grayscale')}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h2
            className={cn(
              'line-clamp-2 leading-snug font-semibold text-pretty',
              !isActive && 'text-muted-foreground',
            )}
          >
            {restaurant.name}
          </h2>
          <p className="truncate font-mono text-sm text-muted-foreground">{menuPath}</p>
          <Badge variant={restaurant.hasMenu ? 'secondary' : 'outline'} className="mt-1">
            {restaurant.hasMenu ? 'Cardápio publicado' : 'Cardápio em preparação'}
          </Badge>
          <div className="mt-1 flex flex-wrap items-center gap-1.5">
            <Badge
              variant={paymentStatus === 'overdue' ? 'destructive' : 'outline'}
              className={cn(paymentStatus === 'dueSoon' && 'border-amber-200 bg-amber-50 text-amber-900')}
            >
              {paymentStatusLabels[paymentStatus]}
            </Badge>
            {paymentDueDate && (
              <time dateTime={paymentDueDate} className="text-xs text-muted-foreground">
                Vencimento {formatPaymentDate(paymentDueDate)}
              </time>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <label htmlFor={switchId} className="cursor-pointer text-xs font-medium text-muted-foreground">
            {isPending ? 'Salvando…' : isActive ? 'Ativo' : 'Inativo'}
          </label>
          <Switch
            id={switchId}
            checked={isActive}
            onCheckedChange={handleActiveChange}
            disabled={isPending}
            aria-label={`Link público de ${restaurant.name}`}
          />
        </div>
      </div>
      <Separator />
      <div className="grid grid-cols-4 divide-x divide-border">
        <a
          href={menuUrl}
          target="_blank"
          rel="noopener noreferrer"
          className={cn(buttonVariants({ variant: 'ghost' }), actionClassName)}
        >
          <ExternalLink data-icon="inline-start" />
          Abrir
        </a>
        <Button variant="ghost" className={actionClassName} onClick={handleCopyLink}>
          <Copy data-icon="inline-start" />
          Copiar link
        </Button>
        <Button variant="ghost" className={actionClassName} onClick={onShowQrCode}>
          <QrCode data-icon="inline-start" />
          QR Code
        </Button>
        <Button variant="ghost" className={actionClassName} onClick={onEdit}>
          <Pencil data-icon="inline-start" />
          Editar
        </Button>
      </div>
    </article>
  )
}
