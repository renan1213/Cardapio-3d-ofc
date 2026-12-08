'use client'

import { Plus } from 'lucide-react'
import { useState } from 'react'

import { correctExpense, recordExpense, removeExpense } from '@/app/admin/actions'
import { FinanceEntryDialog } from '@/components/admin/finance-entry-dialog'
import { Button } from '@/components/ui/button'
import { formatCents, type RecordedExpense } from '@/lib/finance'
import { formatPaymentDate } from '@/lib/restaurants/payment'

type ExpenseListProps = {
  expenses: RecordedExpense[]
  month: string
  today: string
}

export function ExpenseList({ expenses, month, today }: ExpenseListProps) {
  const [selected, setSelected] = useState<{ id: string; expense: RecordedExpense | null } | null>(null)
  const expense = selected?.expense

  return (
    <section aria-labelledby="expense-list-heading" className="overflow-hidden rounded-2xl border bg-card shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
        <h2 id="expense-list-heading" className="font-semibold">Despesas do mês</h2>
        <Button onClick={() => setSelected({ id: crypto.randomUUID(), expense: null })}>
          <Plus data-icon="inline-start" />
          Registrar despesa
        </Button>
      </div>
      {expenses.length === 0 ? (
        <p className="border-t px-4 py-5 text-sm text-muted-foreground sm:px-5">Nenhuma despesa registrada neste mês.</p>
      ) : (
        <ul className="divide-y border-t">
          {expenses.map((item) => (
            <li key={item.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5">
              <div className="min-w-0">
                <h3 className="break-words text-sm font-semibold">{item.description}</h3>
                <p className="mt-1 text-xs text-muted-foreground">
                  {formatCents(item.amountCents)} · Pago em <time dateTime={item.paidOn}>{formatPaymentDate(item.paidOn)}</time>
                </p>
              </div>
              <Button variant="ghost" onClick={() => setSelected({ id: item.id, expense: item })}
                aria-label={`Editar despesa ${item.description}`}>
                Editar
              </Button>
            </li>
          ))}
        </ul>
      )}
      {selected && (
        <FinanceEntryDialog
          kind="expense"
          entry={expense ?? null}
          subtitle="A despesa entra no saldo do mês em que foi paga."
          today={today}
          initialDate={today.startsWith(`${month}-`) ? today : ''}
          close={() => setSelected(null)}
          onSave={(formData) => expense
            ? correctExpense(expense.id, expense.revision, formData)
            : recordExpense(selected.id, formData)}
          onRemove={expense ? () => removeExpense(expense.id, expense.revision) : undefined}
        />
      )}
    </section>
  )
}
