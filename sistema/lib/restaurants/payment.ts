const dateFormatter = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const MILLISECONDS_PER_DAY = 86_400_000
export const DUE_SOON_DAYS = 7

export const paymentStatusLabels = {
  onTime: 'Em dia',
  dueSoon: 'Perto de vencer',
  overdue: 'Atrasado',
  unscheduled: 'Sem vencimento',
} as const

export type PaymentStatus = keyof typeof paymentStatusLabels

export function getPaymentDay(now = new Date()) {
  const parts = Object.fromEntries(dateFormatter.formatToParts(now).map(({ type, value }) => [type, value]))
  return `${parts.year}-${parts.month}-${parts.day}`
}

export function isValidPaymentDate(date: string) {
  if (!/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(date)) return false
  const parsed = new Date(`${date}T00:00:00Z`)
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date
}

export function getPaymentStatus(dueDate: string | null, today: string): PaymentStatus {
  if (!dueDate) return 'unscheduled'
  if (dueDate < today) return 'overdue'

  const daysUntilDue = (Date.parse(dueDate) - Date.parse(today)) / MILLISECONDS_PER_DAY
  return daysUntilDue <= DUE_SOON_DAYS ? 'dueSoon' : 'onTime'
}

export function formatPaymentDate(date: string) {
  const [year, month, day] = date.split('-')
  return `${day}/${month}/${year}`
}
