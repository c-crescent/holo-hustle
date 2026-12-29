import preact from '@preact/preset-vite';
import { defineConfig } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

// One self-contained HTML file: it works on any static host and also opens straight from disk.
export default defineConfig({ base: './', plugins: [preact(), viteSingleFile()] });
