'use client'

import { useState, useTransition, type FormEvent } from 'react'
import { toast } from 'sonner'

import { correctPayment, recordPayment, removePayment } from '@/app/admin/actions'
import { Badge } from '@/components/ui/badge'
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
import { formatCents, formatFinanceMonth, type RecordedPayment } from '@/lib/finance'
import { formatPaymentDate } from '@/lib/restaurants/payment'

type PaymentRow = {
  name: string
  paymentDueDate: string | null
  isActive: boolean
} & (
  | { id: string; payment: RecordedPayment | null }
  | { id: null; payment: RecordedPayment }
)

type PaymentListProps = {
  rows: PaymentRow[]
  month: string
  today: string
}

type PaymentFilter = 'all' | 'paid' | 'pending'

export function PaymentList({ rows, month, today }: PaymentListProps) {
  const [filter, setFilter] = useState<PaymentFilter>('all')
  const [selected, setSelected] = useState<PaymentRow | null>(null)
  const paidCount = rows.filter((row) => row.payment).length
  const visibleRows = rows.filter((row) => filter === 'all' || Boolean(row.payment) === (filter === 'paid'))

  return (
    <section aria-labelledby="payment-list-heading" className="overflow-hidden rounded-2xl border bg-card shadow-xs">
      <div className="p-4 sm:p-5">
        <h2 id="payment-list-heading" className="font-semibold">Pagamentos por restaurante</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {formatFinanceMonth(month)} · {paidCount} com pagamento · {rows.length - paidCount} sem registro
        </p>
        {rows.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <label htmlFor="finance-status" className="text-sm font-medium">Status do pagamento</label>
            <select
              id="finance-status"
              value={filter}
              onChange={(event) => setFilter(event.target.value as PaymentFilter)}
              className="h-9 rounded-lg border border-input bg-background px-2 text-sm outline-ring focus-visible:outline-2"
            >
              <option value="all">Todos</option>
              <option value="paid">Pagos</option>
              <option value="pending">Sem pagamento registrado</option>
            </select>
          </div>
        )}
      </div>

      {visibleRows.length === 0 ? (
        <p className="border-t px-4 py-5 text-sm text-muted-foreground sm:px-5">
          {rows.length === 0 ? 'Nenhum restaurante para exibir neste mês.' : 'Nenhum restaurante com esse status.'}
        </p>
      ) : (
        <ul className="divide-y border-t">
          {visibleRows.map((row) => {
            const { payment, paymentDueDate } = row
            const dueThisMonth = paymentDueDate?.startsWith(`${month}-`) ? paymentDueDate : null
            const overdue = !payment && dueThisMonth !== null && dueThisMonth < today

            return (
              <li key={row.id ?? payment?.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h3 className="break-words text-sm font-semibold">{row.name}</h3>
                    <Badge variant={overdue ? 'destructive' : 'outline'}
                      className={payment ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : undefined}>
                      {payment ? 'Pago' : overdue ? 'Atrasado' : 'Sem registro'}
                    </Badge>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">
                    {payment
                      ? `${formatCents(payment.amountCents)} · Recebido em ${formatPaymentDate(payment.paidOn)}`
                      : dueThisMonth && `Vencimento em ${formatPaymentDate(dueThisMonth)}`}
                  </p>
                  {!row.isActive && (
                    <p className="mt-1 text-xs text-muted-foreground">{row.id ? 'Cardápio inativo' : 'Restaurante excluído'}</p>
                  )}
                </div>
                <Button
                  variant={payment ? 'ghost' : 'outline'}
                  onClick={() => setSelected(row)}
                  aria-label={`${payment ? 'Editar pagamento' : 'Registrar pagamento'} de ${row.name}`}
                >
                  {payment ? 'Editar pagamento' : 'Registrar pagamento'}
                </Button>
              </li>
            )
          })}
        </ul>
      )}

      {selected && <PaymentDialog row={selected} month={month} today={today} close={() => setSelected(null)} />}
    </section>
  )
}

function PaymentDialog({ row, month, today, close }: { row: PaymentRow; month: string; today: string; close: () => void }) {
  const [pending, startTransition] = useTransition()
  const [confirmRemoval, setConfirmRemoval] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const { payment } = row

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (confirmRemoval || pending) return
    const formData = new FormData(event.currentTarget)
    setError(null)
    startTransition(async () => {
      try {
        const result = row.payment === null
          ? await recordPayment(row.id, month, formData)
          : await correctPayment(row.payment.id, row.payment.revision, formData)
        if (!result.ok) {
          setError(result.error ?? 'Não foi possível salvar o pagamento.')
          return
        }
        toast.success('Pagamento salvo')
        close()
      } catch {
        setError('Não foi possível confirmar o pagamento. Atualize a página e confira antes de tentar novamente.')
      }
    })
  }

  function remove() {
    if (!payment) return
    setError(null)
    startTransition(async () => {
      try {
        const result = await removePayment(payment.id, payment.revision)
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

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !pending) close() }}>
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{confirmRemoval ? 'Remover registro?' : payment ? 'Editar pagamento' : 'Registrar pagamento'}</DialogTitle>
          <DialogDescription>{row.name} · Referente a {formatFinanceMonth(month)}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="grid gap-4">
          {confirmRemoval && (
            <p className="text-sm">O pagamento será retirado do histórico e do rateio.</p>
          )}
          <div hidden={confirmRemoval} className="space-y-3">
            <div className="space-y-1.5">
              <label htmlFor="payment-amount" className="font-medium">Valor recebido (R$)</label>
              <Input
                id="payment-amount"
                name="amount"
                inputMode="decimal"
                placeholder="150,00"
                defaultValue={payment ? (payment.amountCents / 100).toFixed(2).replace('.', ',') : undefined}
                maxLength={16}
                disabled={pending || confirmRemoval}
                required
                className="h-10"
              />
            </div>
            <div className="space-y-1.5">
              <label htmlFor="payment-date" className="font-medium">Data do recebimento</label>
              <Input
                id="payment-date"
                name="paidOn"
                type="date"
                defaultValue={payment?.paidOn ?? today}
                max={today}
                disabled={pending || confirmRemoval}
                required
                className="h-10"
              />
            </div>
          </div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            {confirmRemoval ? (
              <>
                <Button type="button" variant="outline" disabled={pending} onClick={() => { setError(null); setConfirmRemoval(false) }}>
                  Voltar
                </Button>
                <Button type="button" variant="destructive" disabled={pending} onClick={remove}>Confirmar remoção</Button>
              </>
            ) : (
              <>
                {payment && (
                  <Button type="button" variant="ghost" disabled={pending} onClick={() => { setError(null); setConfirmRemoval(true) }}>
                    Remover registro
                  </Button>
                )}
                <Button type="button" variant="outline" disabled={pending} onClick={close}>Cancelar</Button>
                <Button type="submit" disabled={pending}>{pending ? 'Salvando…' : 'Salvar pagamento'}</Button>
              </>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
