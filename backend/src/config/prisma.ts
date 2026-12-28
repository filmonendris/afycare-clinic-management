import { PrismaClient } from '@prisma/client'

declare global {
  var __afyacarePrisma: PrismaClient | undefined
}

/**
 * Returns the shared PrismaClient singleton without connecting eagerly.
 * In development watch mode, caches the instance on globalThis to avoid exhausting MySQL connections.
 */
export function getPrismaClient(): PrismaClient {
  if (!globalThis.__afyacarePrisma) {
    globalThis.__afyacarePrisma = new PrismaClient({
      log:
        process.env.NODE_ENV === 'development'
          ? ['warn', 'error']
          : ['error'],
    })
  }
  return globalThis.__afyacarePrisma
}

/**
 * Cleanly closes the shared PrismaClient connection pool if initialized.
 */
export async function disconnectPrisma(): Promise<void> {
  if (globalThis.__afyacarePrisma) {
    await globalThis.__afyacarePrisma.$disconnect()
    globalThis.__afyacarePrisma = undefined
  }
}
