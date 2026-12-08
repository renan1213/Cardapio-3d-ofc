import { readFile } from 'node:fs/promises'
import { Client } from 'pg'

const productionBuild = process.argv.includes('--finance-production')
if (productionBuild && process.env.VERCEL_ENV !== 'production') process.exit(0)

const connectionString = process.env.DATABASE_URL
if (!connectionString) throw new Error('Configure a variável de ambiente DATABASE_URL.')

const files = productionBuild ? ['financeiro.sql'] : ['schema.sql', 'financeiro.sql']
const client = new Client({ connectionString, connectionTimeoutMillis: 5000, statement_timeout: 10000 })
await client.connect()

try {
  for (const file of files) {
    const sql = await readFile(new URL(`../db/${file}`, import.meta.url), 'utf8')
    await client.query(sql)
  }
  console.log('Estrutura do banco atualizada.')
} finally {
  await client.end()
}
