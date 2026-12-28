import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  loadLocalEnvFiles,
  resolveSafeTestDatabaseUrl,
} from '../tests/helpers/testDbConfig.js'

const currentDir = path.dirname(fileURLToPath(import.meta.url))
const backendRoot = path.resolve(currentDir, '..')

loadLocalEnvFiles()

try {
  resolveSafeTestDatabaseUrl(process.env)
} catch (error) {
  console.error(
    'Error:',
    error instanceof Error ? error.message : 'Invalid TEST_DATABASE_URL.',
  )
  process.exit(1)
}

const vitestBin = path.join(
  backendRoot,
  'node_modules',
  'vitest',
  'vitest.mjs',
)

const result = spawnSync(
  process.execPath,
  [vitestBin, 'run', '--config', 'vitest.db.config.ts'],
  {
    cwd: backendRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      REQUIRE_DB_TESTS: '1',
    },
  },
)

if (result.error) {
  console.error('Failed to launch Vitest:', result.error.message)
  process.exit(1)
}

process.exit(result.status ?? 1)
