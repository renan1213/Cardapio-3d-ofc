'use client'

import { useState } from 'react'

import { correctPayment, recordPayment, removePayment } from '@/app/admin/actions'
import { FinanceEntryDialog } from '@/components/admin/finance-entry-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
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
  const selectedPayment = selected?.payment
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

      {selected && (
        <FinanceEntryDialog
          kind="payment"
          entry={selectedPayment ?? null}
          subtitle={`${selected.name} · Referente a ${formatFinanceMonth(month)}`}
          today={today}
          close={() => setSelected(null)}
          onSave={(formData) => selectedPayment
            ? correctPayment(selectedPayment.id, selectedPayment.revision, formData)
            : recordPayment(selected.id, month, formData)}
          onRemove={selectedPayment ? () => removePayment(selectedPayment.id, selectedPayment.revision) : undefined}
        />
      )}
    </section>
  )
}
