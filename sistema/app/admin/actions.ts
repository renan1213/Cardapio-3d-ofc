'use server'

import { and, eq, sql } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { redirect, unstable_rethrow } from 'next/navigation'

import { endSession, isSameOriginAdminAction, requireAdmin } from '@/lib/auth/session'
import { db } from '@/lib/db'
import { financeExpenses, restaurantPayments, restaurants } from '@/lib/db/schema'
import { isFinanceMonth, parseAmountCents } from '@/lib/finance'
import { getProductionUrl } from '@/lib/public-url'
import { getPaymentDay, isValidPaymentDate } from '@/lib/restaurants/payment'
import { parseRestaurantForm, type RestaurantFieldErrors } from '@/lib/restaurants/validation'

export type ActionResult =
  | { ok: true }
  | { ok: false; error?: string; fieldErrors?: RestaurantFieldErrors }

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

const SLUG_TAKEN: ActionResult = {
  ok: false,
  fieldErrors: { slug: 'Este link já está em uso por outro restaurante.' },
}

const MENU_TAKEN: ActionResult = {
  ok: false,
  fieldErrors: { menuKey: 'Este cardápio já está vinculado a outro restaurante.' },
}

const NOT_FOUND: ActionResult = {
  ok: false,
  error: 'Restaurante não encontrado. Atualize a página e tente novamente.',
}

function isValidId(id: unknown): id is string {
  return typeof id === 'string' && UUID_PATTERN.test(id)
}

function uniqueViolationResult(error: unknown): ActionResult | undefined {
  const candidates = [error, (error as { cause?: unknown } | null)?.cause]
  for (const candidate of candidates) {
    if (typeof candidate !== 'object' || candidate === null) continue

    const violation = candidate as { code?: string; constraint?: string }
    if (violation.code === '23505') {
      return violation.constraint === 'restaurants_menu_key_unique' ? MENU_TAKEN : SLUG_TAKEN
    }
  }
}

async function saveChange(change: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    if (!(await isSameOriginAdminAction())) {
      return { ok: false, error: 'Abra o painel diretamente para salvar alterações.' }
    }
    await requireAdmin()
    const result = await change()
    if (result.ok) {
      revalidatePath('/admin')
      revalidatePath('/admin/financeiro')
    }
    return result
  } catch (error) {
    unstable_rethrow(error)
    const conflict = uniqueViolationResult(error)
    if (conflict) return conflict

    console.error('Falha ao salvar uma alteração no painel.', error instanceof Error ? error.name : '')
    return {
      ok: false,
      error: 'Não foi possível confirmar a alteração. Atualize o painel antes de tentar de novo.',
    }
  }
}

export async function createRestaurant(formData: FormData): Promise<ActionResult> {
  return saveChange(async () => {
    const parsed = parseRestaurantForm(formData, getProductionUrl())
    if (!parsed.ok) return { ok: false, fieldErrors: parsed.fieldErrors }

    await db.insert(restaurants).values(parsed.data)
    return { ok: true }
  })
}

export async function updateRestaurant(id: string, formData: FormData): Promise<ActionResult> {
  return saveChange(async () => {
    if (!isValidId(id)) return NOT_FOUND

    const parsed = parseRestaurantForm(formData, getProductionUrl())
    if (!parsed.ok) return { ok: false, fieldErrors: parsed.fieldErrors }

    const [updated] = await db
      .update(restaurants)
      .set({
        ...parsed.data,
        paymentDueDate: formData.has('paymentDueDate') ? parsed.data.paymentDueDate : undefined,
        updatedAt: new Date(),
      })
      .where(eq(restaurants.id, id))
      .returning({ id: restaurants.id })
    return updated ? { ok: true } : NOT_FOUND
  })
}

export async function setRestaurantActive(id: string, isActive: boolean): Promise<ActionResult> {
  return saveChange(async () => {
    if (!isValidId(id) || typeof isActive !== 'boolean') return NOT_FOUND

    const [updated] = await db
      .update(restaurants)
      .set({ isActive, updatedAt: new Date() })
      .where(eq(restaurants.id, id))
      .returning({ id: restaurants.id })
    return updated ? { ok: true } : NOT_FOUND
  })
}

export async function deleteRestaurant(id: string): Promise<ActionResult> {
  return saveChange(async () => {
    if (!isValidId(id)) return NOT_FOUND

    const [deleted] = await db
      .delete(restaurants)
      .where(eq(restaurants.id, id))
      .returning({ id: restaurants.id })
    return deleted ? { ok: true } : NOT_FOUND
  })
}

const PAYMENT_CHANGED: ActionResult = {
  ok: false,
  error: 'O registro mudou desde que você abriu o formulário. Atualize a página e confira o pagamento.',
}

function readPaidEntry(formData: FormData, dateLabel: string) {
  const amountCents = parseAmountCents(formData.get('amount'))
  if (amountCents === null) {
    return { ok: false, error: 'Informe um valor maior que zero em reais. Exemplo: 150,00.' } as const
  }

  const paidOn = formData.get('paidOn')
  if (typeof paidOn !== 'string' || !isValidPaymentDate(paidOn) || paidOn > getPaymentDay()) {
    return { ok: false, error: `Informe uma data ${dateLabel} válida, até hoje.` } as const
  }

  return { ok: true, details: { amountCents, paidOn } } as const
}

function isValidRevision(revision: number) {
  return Number.isInteger(revision) && revision > 0 && revision < 2_147_483_647
}

export async function recordPayment(id: string | null, month: string, formData: FormData): Promise<ActionResult> {
  return saveChange(async () => {
    if (!isValidId(id) || !isFinanceMonth(month)) return NOT_FOUND

    const payment = readPaidEntry(formData, 'de recebimento')
    if (!payment.ok) return payment

    return db.transaction(async (tx) => {
      const [restaurant] = await tx.select({ name: restaurants.name })
        .from(restaurants)
        .where(eq(restaurants.id, id))
        .for('key share')
      if (!restaurant) return NOT_FOUND

      const [inserted] = await tx.insert(restaurantPayments)
        .values({
          restaurantId: id,
          restaurantName: restaurant.name,
          referenceMonth: `${month}-01`,
          ...payment.details,
        })
        .onConflictDoNothing({ target: [restaurantPayments.restaurantId, restaurantPayments.referenceMonth] })
        .returning({ id: restaurantPayments.id })

      return inserted ? { ok: true } : PAYMENT_CHANGED
    })
  })
}

export async function correctPayment(id: string, revision: number, formData: FormData): Promise<ActionResult> {
  return saveChange(async () => {
    if (!isValidId(id) || !isValidRevision(revision)) return PAYMENT_CHANGED

    const payment = readPaidEntry(formData, 'de recebimento')
    if (!payment.ok) return payment

    const [updated] = await db.update(restaurantPayments)
      .set({ ...payment.details, revision: sql`${restaurantPayments.revision} + 1` })
      .where(and(eq(restaurantPayments.id, id), eq(restaurantPayments.revision, revision)))
      .returning({ id: restaurantPayments.id })

    return updated ? { ok: true } : PAYMENT_CHANGED
  })
}

export async function removePayment(id: string, revision: number): Promise<ActionResult> {
  return saveChange(async () => {
    if (!isValidId(id) || !isValidRevision(revision)) return PAYMENT_CHANGED

    const [removed] = await db.delete(restaurantPayments)
      .where(and(eq(restaurantPayments.id, id), eq(restaurantPayments.revision, revision)))
      .returning({ id: restaurantPayments.id })

    return removed ? { ok: true } : PAYMENT_CHANGED
  })
}

const EXPENSE_CHANGED: ActionResult = {
  ok: false,
  error: 'Atualize a página e confira se a despesa já foi registrada, alterada ou removida.',
}

function readExpenseDetails(formData: FormData) {
  const description = formData.get('description')
  const trimmed = typeof description === 'string' ? description.trim() : ''
  if (!trimmed || trimmed.length > 120) {
    return { ok: false, error: 'Informe uma descrição da despesa com até 120 caracteres.' } as const
  }

  const expense = readPaidEntry(formData, 'de pagamento')
  if (!expense.ok) return expense

  return { ok: true, details: { ...expense.details, description: trimmed } } as const
}

export async function recordExpense(id: string, formData: FormData): Promise<ActionResult> {
  return saveChange(async () => {
    if (!isValidId(id)) return EXPENSE_CHANGED
    const expense = readExpenseDetails(formData)
    if (!expense.ok) return expense

    const [inserted] = await db.insert(financeExpenses)
      .values({ id, ...expense.details })
      .onConflictDoNothing({ target: financeExpenses.id })
      .returning({ id: financeExpenses.id })

    return inserted ? { ok: true } : EXPENSE_CHANGED
  })
}

export async function correctExpense(id: string, revision: number, formData: FormData): Promise<ActionResult> {
  return saveChange(async () => {
    if (!isValidId(id) || !isValidRevision(revision)) return EXPENSE_CHANGED
    const expense = readExpenseDetails(formData)
    if (!expense.ok) return expense

    const [updated] = await db.update(financeExpenses)
      .set({ ...expense.details, revision: sql`${financeExpenses.revision} + 1` })
      .where(and(eq(financeExpenses.id, id), eq(financeExpenses.revision, revision)))
      .returning({ id: financeExpenses.id })

    return updated ? { ok: true } : EXPENSE_CHANGED
  })
}

export async function removeExpense(id: string, revision: number): Promise<ActionResult> {
  return saveChange(async () => {
    if (!isValidId(id) || !isValidRevision(revision)) return EXPENSE_CHANGED

    const [removed] = await db.delete(financeExpenses)
      .where(and(eq(financeExpenses.id, id), eq(financeExpenses.revision, revision)))
      .returning({ id: financeExpenses.id })

    return removed ? { ok: true } : EXPENSE_CHANGED
  })
}

export async function logout() {
  if (!(await isSameOriginAdminAction())) redirect('/admin')
  await endSession()
  redirect('/admin/login')
}
