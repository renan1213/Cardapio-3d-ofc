import type { Metadata } from 'next'

import { AdminHeader } from '@/components/admin/admin-header'
import { PaymentList } from '@/components/admin/payment-list'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { requireAdmin } from '@/lib/auth/session'
import { formatCents, formatFinanceMonth, isFinanceMonth, splitReceipts } from '@/lib/finance'
import { getFinanceMonth } from '@/lib/finance-queries'
import { formatPaymentDate, getPaymentDay } from '@/lib/restaurants/payment'

export const metadata: Metadata = { title: 'Financeiro' }

export default async function FinancePage({ searchParams }: { searchParams: Promise<{ mes?: string | string[] }> }) {
  await requireAdmin()

  const today = getPaymentDay()
  const { mes } = await searchParams
  const month = isFinanceMonth(mes) ? mes : today.slice(0, 7)
  const { customers, payments } = await getFinanceMonth(month)
  const monthlyPayments = payments.filter((payment) => payment.referenceMonth === `${month}-01`)
  const paymentsByRestaurant = new Map(monthlyPayments.map((payment) => [payment.restaurantId, payment]))
  const rows = [
    ...customers.map((customer) => ({
      ...customer,
      payment: paymentsByRestaurant.get(customer.id) ?? null,
    })),
    ...monthlyPayments.filter((payment) => payment.restaurantId === null).map((payment) => ({
      id: null,
      name: payment.restaurantName,
      paymentDueDate: null,
      isActive: false,
      payment,
    })),
  ].sort((first, second) => first.name.localeCompare(second.name, 'pt-BR', { sensitivity: 'base' }))

  const receipts = payments.filter((payment) => payment.paidOn.startsWith(`${month}-`))
  const received = receipts.reduce((total, payment) => total + payment.amountCents, 0)
  const shares = splitReceipts(received)

  return (
    <div className="min-h-dvh">
      <AdminHeader section="finance" />
      <main className="relative mx-auto -mt-7 flex w-full max-w-2xl flex-col gap-4 px-4 pb-16">
        <form action="/admin/financeiro" className="flex flex-wrap items-end gap-3 rounded-2xl border bg-card p-4 shadow-sm">
          <div className="min-w-40 flex-1 space-y-1">
            <label htmlFor="finance-month" className="text-sm font-medium">Mês de referência</label>
            <Input
              key={month}
              id="finance-month"
              name="mes"
              type="month"
              defaultValue={month}
              placeholder="AAAA-MM"
              pattern="[0-9]{4}-[0-9]{2}"
              required
              className="h-10 bg-background"
            />
          </div>
          <Button type="submit" size="lg" className="h-10">Ver mês</Button>
        </form>

        <section aria-labelledby="distribution-heading" className="rounded-2xl border bg-card p-4 shadow-xs sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 id="distribution-heading" className="font-semibold">Divisão dos recebimentos</h2>
              <p className="text-sm text-muted-foreground">{formatFinanceMonth(month)}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-muted-foreground">Total recebido</p>
              <p className="text-xl font-semibold tracking-tight tabular-nums">{formatCents(received)}</p>
            </div>
          </div>
          <dl className="mt-4 grid grid-cols-1 gap-2 min-[380px]:grid-cols-3">
            {shares.map((share, index) => (
              <div key={index} className="min-w-0 rounded-xl bg-secondary px-3 py-2.5">
                <dt className="text-xs font-medium text-secondary-foreground">Pessoa {index + 1}</dt>
                <dd className="break-words font-semibold tabular-nums sm:text-lg">{formatCents(share)}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-xs text-muted-foreground">
            O rateio segue a data do recebimento. Quando sobram centavos, eles são distribuídos de um em um na ordem das pessoas.
          </p>
          {receipts.length > 0 && (
            <details className="mt-4 border-t pt-3 text-sm">
              <summary className="cursor-pointer font-medium">Ver recebimentos do mês ({receipts.length})</summary>
              <ul className="mt-2 divide-y">
                {receipts.map((payment) => (
                  <li key={payment.id} className="flex items-start justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <p className="break-words font-medium">{payment.restaurantName}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatPaymentDate(payment.paidOn)} · Referente a {formatFinanceMonth(payment.referenceMonth.slice(0, 7))}
                      </p>
                    </div>
                    <span className="shrink-0 font-medium tabular-nums">{formatCents(payment.amountCents)}</span>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </section>

        <PaymentList key={month} rows={rows} month={month} today={today} />
      </main>
    </div>
  )
}
