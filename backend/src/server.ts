import { createApp } from './app.js'
import { loadEnv } from './config/env.js'
import { loadLocalEnvFiles } from './config/loadLocalEnv.js'
import { createLogger } from './config/logger.js'
import { disconnectPrisma } from './config/prisma.js'

const SHUTDOWN_TIMEOUT_MS = 10_000

loadLocalEnvFiles()
const env = loadEnv()
const logger = createLogger(env)
const app = createApp({ env, logger })

const server = app.listen(env.PORT, () => {
  logger.info(
    { port: env.PORT, env: env.NODE_ENV },
    'AfyaCare backend server listening',
  )
})

let isShuttingDown = false

function shutdown(signal: 'SIGINT' | 'SIGTERM'): void {
  if (isShuttingDown) {
    return
  }
  isShuttingDown = true

  logger.info({ signal }, 'Shutdown signal received, closing HTTP server')

  const forceTimer = setTimeout(() => {
    logger.error('Graceful shutdown timed out, forcing exit')
    process.exit(1)
  }, SHUTDOWN_TIMEOUT_MS)
  forceTimer.unref()

  server.close((err) => {
    clearTimeout(forceTimer)
    void disconnectPrisma()
      .catch((disconnectErr: unknown) => {
        logger.error({ err: disconnectErr }, 'Error disconnecting Prisma')
      })
      .finally(() => {
        if (err) {
          logger.error({ err }, 'Error while closing HTTP server')
          process.exit(1)
        }
        logger.info('HTTP server closed cleanly')
        process.exit(0)
      })
  })
}

process.on('SIGINT', () => shutdown('SIGINT'))
process.on('SIGTERM', () => shutdown('SIGTERM'))
