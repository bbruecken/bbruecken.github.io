import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => ({
  base: './', // works from any sub-folder of the site
  // Many tests ride for minutes of game time, and the machines that run them differ in speed.
  test: { include: ['tests/**/*.test.ts'], testTimeout: 180_000 },
  build: {
    chunkSizeWarningLimit: 1200,
    // Each page is built on its own, so each is one script with no shared chunks
    // and can be packed into a single file. `--mode ride` adds the test track.
    ...(mode === 'ride' ? { emptyOutDir: false, rollupOptions: { input: 'ride.html' } } : {}),
  },
}));
