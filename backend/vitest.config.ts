import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts', 'src/**/*.test.ts'],
    exclude: ['tests/database.test.ts', '**/node_modules/**', '**/dist/**'],
    restoreMocks: true,
    clearMocks: true,
  },
})
