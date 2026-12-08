import 'server-only'

import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool } from 'pg'

import * as schema from './schema'

// Reuse a single pool across hot reloads in development.
const globalForDb = globalThis as typeof globalThis & { pgPool?: Pool }

function createPool() {
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
    query_timeout: 8000,
  })
  pool.on('error', (error) => console.error('Conexão ociosa com o PostgreSQL interrompida.', error.message))
  return pool
}

export const pool = globalForDb.pgPool ?? createPool()

if (process.env.NODE_ENV !== 'production') {
  globalForDb.pgPool = pool
}

export const db = drizzle(pool, { schema })
