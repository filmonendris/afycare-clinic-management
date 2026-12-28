import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { loadLocalEnvFiles } from '../src/config/loadLocalEnv.js'
import { resolveSafeTestDatabaseUrl } from '../src/config/testDatabase.js'

const currentDir = path.dirname(fileURLToPath(import.meta.url))
const backendRoot = path.resolve(currentDir, '..')

loadLocalEnvFiles()

let testDatabaseUrl: string
try {
  testDatabaseUrl = resolveSafeTestDatabaseUrl(process.env)
} catch (error) {
  console.error(
    'Error:',
    error instanceof Error ? error.message : 'Invalid TEST_DATABASE_URL.',
  )
  process.exit(1)
}

const prismaCliPath = path.join(
  backendRoot,
  'node_modules',
  'prisma',
  'build',
  'index.js',
)

if (!existsSync(prismaCliPath)) {
  console.error('Error: Prisma CLI entrypoint not found in backend/node_modules.')
  process.exit(1)
}

const result = spawnSync(
  process.execPath,
  [prismaCliPath, 'migrate', 'deploy'],
  {
    cwd: backendRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      DATABASE_URL: testDatabaseUrl,
    },
  },
)

if (result.error) {
  console.error('Failed to launch Prisma CLI:', result.error.message)
  process.exit(1)
}

process.exit(result.status ?? 1)
