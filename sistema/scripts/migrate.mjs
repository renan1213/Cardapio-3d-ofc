import { readFile } from 'node:fs/promises'
import { Client } from 'pg'

const connectionString = process.env.DATABASE_URL
if (!connectionString) throw new Error('Configure a variável de ambiente DATABASE_URL.')

const sql = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')
const client = new Client({ connectionString })
await client.connect()

try {
  await client.query(sql)
  console.log('Estrutura do banco atualizada.')
} finally {
  await client.end()
}
