import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts', 'server/**/*.test.ts', 'db/**/*.test.ts', 'scripts/**/*.test.ts'],
    environment: 'node',
    // I test del server preparano un Postgres in memoria con i dati reali:
    // con tutti i file in parallelo servono alcuni secondi.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
