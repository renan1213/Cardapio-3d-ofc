'use client'

import { useState, useTransition, type FormEvent } from 'react'
import { toast } from 'sonner'

import type { ActionResult } from '@/app/admin/actions'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { formatFinanceMonth } from '@/lib/finance'

type FinanceEntryDialogProps = {
  kind: 'payment' | 'expense'
  entry: { amountCents: number; paidOn: string; description?: string } | null
  subtitle: string
  today: string
  initialDate?: string
  close: () => void
  onSave: (formData: FormData) => Promise<ActionResult>
  onRemove?: () => Promise<ActionResult>
}

export function FinanceEntryDialog({
  kind,
  entry,
  subtitle,
  today,
  initialDate = today,
  close,
  onSave,
  onRemove,
}: FinanceEntryDialogProps) {
  const [pending, startTransition] = useTransition()
  const [confirmRemoval, setConfirmRemoval] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const isExpense = kind === 'expense'
  const label = isExpense ? 'despesa' : 'pagamento'
  const title = entry ? `Editar ${label}` : `Registrar ${label}`

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (confirmRemoval || pending) return
    const formData = new FormData(event.currentTarget)
    setError(null)
    startTransition(async () => {
      try {
        const result = await onSave(formData)
        if (!result.ok) {
          setError(result.error ?? 'Não foi possível salvar o registro.')
          return
        }
        if (isExpense) {
          const paidOn = String(formData.get('paidOn'))
          toast.success('Despesa salva', { description: formatFinanceMonth(paidOn.slice(0, 7)) })
        } else {
          toast.success('Pagamento salvo')
        }
        close()
      } catch {
        setError('Não foi possível confirmar o registro. Atualize a página e confira antes de tentar novamente.')
      }
    })
  }

  function remove() {
    if (!onRemove || pending) return
    setError(null)
    startTransition(async () => {
      try {
        const result = await onRemove()
        if (!result.ok) {
          setError(result.error ?? 'Não foi possível remover o registro.')
          return
        }
        toast.success('Registro removido')
        close()
      } catch {
        setError('Não foi possível confirmar a remoção. Atualize a página para conferir o registro.')
      }
    })
  }

  function showRemoval(next: boolean) {
    setError(null)
    setConfirmRemoval(next)
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) close() }}>
      <DialogContent showCloseButton={false} className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{confirmRemoval ? 'Remover registro?' : title}</DialogTitle>
          <DialogDescription>{subtitle}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          {confirmRemoval && (
            <p className="text-sm">
              {isExpense
                ? 'A despesa será retirada do histórico e o saldo do mês será recalculado.'
                : 'O pagamento será retirado do histórico e do rateio.'}
            </p>
          )}
          <fieldset hidden={confirmRemoval} disabled={pending || confirmRemoval} className="min-w-0 space-y-3">
            {isExpense && (
              <div className="space-y-1.5">
                <label htmlFor="entry-description" className="font-medium">Descrição da despesa</label>
                <Input
                  id="entry-description"
                  name="description"
                  placeholder="Ex. hospedagem"
                  defaultValue={entry?.description}
                  maxLength={120}
                  required
                  className="h-10"
                />
              </div>
            )}
            <div className="space-y-1.5">
              <label htmlFor="entry-amount" className="font-medium">
                {isExpense ? 'Valor pago (R$)' : 'Valor recebido (R$)'}
              </label>
              <Input
                id="entry-amount"
                name="amount"
                inputMode="decimal"
                placeholder="150,00"
                defaultValue={entry ? (entry.amountCents / 100).toFixed(2).replace('.', ',') : undefined}
                maxLength={16}
                required
                className="h-10"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="entry-date" className="font-medium">
                {isExpense ? 'Data do pagamento' : 'Data do recebimento'}
              </label>
              <Input
                id="entry-date"
                name="paidOn"
                type="date"
                defaultValue={entry?.paidOn ?? initialDate}
                max={today}
                required
                className="h-10"
              />
            </div>
          </fieldset>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            {confirmRemoval ? (
              <>
                <Button type="button" variant="outline" disabled={pending} onClick={() => showRemoval(false)}>Voltar</Button>
                <Button type="button" variant="destructive" disabled={pending} onClick={remove}>Confirmar remoção</Button>
              </>
            ) : (
              <>
                {onRemove && (
                  <Button type="button" variant="ghost" disabled={pending} onClick={() => showRemoval(true)}>
                    Remover registro
                  </Button>
                )}
                <Button type="button" variant="outline" disabled={pending} onClick={close}>Cancelar</Button>
                <Button type="submit" disabled={pending}>{pending ? 'Salvando…' : `Salvar ${label}`}</Button>
              </>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
