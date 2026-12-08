import { isValidPaymentDate } from '@/lib/restaurants/payment'

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
const monthFormatter = new Intl.DateTimeFormat('pt-BR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

export type RecordedPayment = {
  id: string
  restaurantId: string | null
  restaurantName: string
  referenceMonth: string
  paidOn: string
  amountCents: number
  revision: number
}

export type RecordedExpense = {
  id: string
  description: string
  paidOn: string
  amountCents: number
  revision: number
}

export function isFinanceMonth(month: unknown): month is string {
  return typeof month === 'string' && isValidPaymentDate(`${month}-01`)
}

export function formatFinanceMonth(month: string) {
  return monthFormatter.format(new Date(`${month}-01T00:00:00Z`))
}

export function formatCents(cents: number) {
  return currency.format(cents / 100)
}

export function parseAmountCents(value: FormDataEntryValue | null) {
  if (typeof value !== 'string') return null

  const amount = value.trim()
  // Accept a decimal comma, a decimal point, or correctly grouped Brazilian amounts.
  const normalized = /^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(amount)
    ? amount.replaceAll('.', '')
    : amount
  if (!/^\d{1,8}([,.]\d{1,2})?$/.test(normalized)) return null

  const [whole, fraction = ''] = normalized.split(/[,.]/)
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
  return cents > 0 && cents <= 2_147_483_647 ? cents : null
}

export function splitAvailableBalance(balanceCents: number) {
  const cents = Math.max(0, balanceCents)
  const share = Math.floor(cents / 3)
  const remainingCents = cents % 3
  return [0, 1, 2].map((slot) => share + Number(slot < remainingCents))
}
