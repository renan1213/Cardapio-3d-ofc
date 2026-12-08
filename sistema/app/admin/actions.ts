'use server'

import { eq } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { redirect, unstable_rethrow } from 'next/navigation'

import { endSession, isSameOriginAdminAction, requireAdmin } from '@/lib/auth/session'
import { db } from '@/lib/db'
import { restaurants } from '@/lib/db/schema'
import { getProductionUrl } from '@/lib/public-url'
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
    if (result.ok) revalidatePath('/admin')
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

export async function logout() {
  if (!(await isSameOriginAdminAction())) redirect('/admin')
  await endSession()
  redirect('/admin/login')
}
