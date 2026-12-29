import { defineConfig } from 'vitest/config';
import { viteSingleFile } from 'vite-plugin-singlefile';

// One self-contained HTML file: it works on any static host and also opens straight from disk.
export default defineConfig({
  base: './',
  plugins: [viteSingleFile()],
  test: { include: ['test/**/*.test.ts'] },
});
