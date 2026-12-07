import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build` emits one self-contained dist/index.html teammates can open on their own laptop.
export default defineConfig({ plugins: [react(), viteSingleFile()] });
