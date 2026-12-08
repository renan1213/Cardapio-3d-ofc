import { sql } from 'drizzle-orm'
import { bigint, boolean, check, date, index, integer, pgTable, text, timestamp, unique, uuid } from 'drizzle-orm/pg-core'

// Keep this schema aligned with db/schema.sql and db/financeiro.sql.

export const restaurants = pgTable('restaurants', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  menuKey: text('menu_key').unique('restaurants_menu_key_unique'),
  externalMenuUrl: text('external_menu_url'),
  description: text('description'),
  paymentDueDate: date('payment_due_date', { mode: 'string' }),
  brandColor: text('brand_color').notNull().default('#1f3fae'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const restaurantPayments = pgTable('restaurant_payments', {
  id: uuid('id').primaryKey().defaultRandom(),
  restaurantId: uuid('restaurant_id').references(() => restaurants.id, { onDelete: 'set null' }),
  restaurantName: text('restaurant_name').notNull(),
  referenceMonth: date('reference_month', { mode: 'string' }).notNull(),
  paidOn: date('paid_on', { mode: 'string' }).notNull(),
  amountCents: integer('amount_cents').notNull(),
  revision: integer('revision').notNull().default(1),
}, (table) => [
  check('restaurant_payments_positive_amount', sql`${table.amountCents} > 0`),
  check('restaurant_payments_month_start', sql`EXTRACT(DAY FROM ${table.referenceMonth}) = 1`),
  unique('restaurant_payments_restaurant_month_unique').on(table.restaurantId, table.referenceMonth),
  index('restaurant_payments_reference_month_idx').on(table.referenceMonth),
  index('restaurant_payments_paid_on_idx').on(table.paidOn),
])

export const financeExpenses = pgTable('finance_expenses', {
  id: uuid('id').primaryKey(),
  description: text('description').notNull(),
  paidOn: date('paid_on', { mode: 'string' }).notNull(),
  amountCents: integer('amount_cents').notNull(),
  revision: integer('revision').notNull().default(1),
}, (table) => [
  check('finance_expenses_positive_amount', sql`${table.amountCents} > 0`),
  check('finance_expenses_description_length', sql`char_length(trim(${table.description})) BETWEEN 1 AND 120`),
  index('finance_expenses_paid_on_idx').on(table.paidOn),
])

export const adminSessions = pgTable('admin_sessions', {
  tokenHash: text('token_hash').primaryKey(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const adminLoginAttempts = pgTable(
  'admin_login_attempts',
  {
    id: bigint('id', { mode: 'number' }).primaryKey().generatedAlwaysAsIdentity(),
    ip: text('ip').notNull(),
    attemptedAt: timestamp('attempted_at', { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index('admin_login_attempts_ip_attempted_at_idx').on(table.ip, table.attemptedAt)],
)
