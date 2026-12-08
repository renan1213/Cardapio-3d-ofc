import 'server-only'

import { and, desc, eq, gte, lte, or } from 'drizzle-orm'

import { db } from '@/lib/db'
import { financeExpenses, restaurantPayments, restaurants } from '@/lib/db/schema'

export async function getFinanceMonth(month: string) {
  const firstDay = `${month}-01`
  const monthEnd = new Date(`${firstDay}T00:00:00Z`)
  monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1, 0)
  const lastDay = monthEnd.toISOString().slice(0, 10)

  // A single snapshot keeps the month's receipts, expenses and payment statuses consistent.
  return db.transaction(async (tx) => {
    const customers = await tx.select({
      id: restaurants.id,
      name: restaurants.name,
      paymentDueDate: restaurants.paymentDueDate,
      isActive: restaurants.isActive,
    }).from(restaurants)

    const payments = await tx.select()
      .from(restaurantPayments)
      .where(or(
        eq(restaurantPayments.referenceMonth, firstDay),
        and(gte(restaurantPayments.paidOn, firstDay), lte(restaurantPayments.paidOn, lastDay)),
      ))
      .orderBy(desc(restaurantPayments.paidOn), desc(restaurantPayments.id))

    const expenses = await tx.select()
      .from(financeExpenses)
      .where(and(gte(financeExpenses.paidOn, firstDay), lte(financeExpenses.paidOn, lastDay)))
      .orderBy(desc(financeExpenses.paidOn), desc(financeExpenses.id))

    return { customers, payments, expenses }
  }, { isolationLevel: 'repeatable read', accessMode: 'read only' })
}
