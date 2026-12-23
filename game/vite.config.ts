import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './', // works from any sub-folder of the site
  test: { include: ['tests/**/*.test.ts'] },
  build: { chunkSizeWarningLimit: 800 },
});
