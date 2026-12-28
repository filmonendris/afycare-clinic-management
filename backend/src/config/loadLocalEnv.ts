import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const currentDir = path.dirname(fileURLToPath(import.meta.url))
// Works identically from src/config/ and dist/config/
const backendRoot = path.resolve(currentDir, '../..')
const repoRoot = path.resolve(backendRoot, '..')

/**
 * Loads local .env files (backend/.env first, then root ../.env) if they exist,
 * without overwriting variables already present in process.env.
 * Effective precedence: shell variables > backend/.env > root .env.
 * Never prints warnings for absent files or logs variable values.
 */
export function loadLocalEnvFiles(): void {
  const candidates = [
    path.join(backendRoot, '.env'),
    path.join(repoRoot, '.env'),
  ]

  for (const envPath of candidates) {
    if (existsSync(envPath)) {
      process.loadEnvFile(envPath)
    }
  }
}
