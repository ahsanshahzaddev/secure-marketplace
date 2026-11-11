import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { sqliteAdapter } from '@payloadcms/db-sqlite'
import { buildConfig } from 'payload'
import { collections } from './collections'
import { env } from './server/env'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

export default buildConfig({
  secret: env.PAYLOAD_SECRET,
  serverURL: env.APP_URL,
  admin: {
    user: 'users',
  },
  // GraphQL is disabled by policy (ADR 002); all queries go through our service layer.
  graphQL: {
    disable: true,
    disableIntrospectionInProduction: true,
    disablePlaygroundInProduction: true,
  },
  collections,
  db: sqliteAdapter({
    client: {
      url: env.DATABASE_URL,
    },
    busyTimeout: 5000,
    wal: true,
    // Strict migration-driven schema changes (no auto-push in dev or prod).
    push: false,
    migrationDir: path.resolve(dirname, 'migrations'),
  }),
  typescript: {
    outputFile: path.resolve(dirname, 'payload-types.ts'),
  },
})
