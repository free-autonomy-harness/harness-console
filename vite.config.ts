import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { BASE_PATH } from './src/config.ts';

export default defineConfig({
  plugins: [react()],
  base: BASE_PATH,
});
