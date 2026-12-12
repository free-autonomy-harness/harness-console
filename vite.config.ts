import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { BASE_PATH } from './src/config.ts';

// ESM-сборка libsodium-wrappers ссылается на несуществующий рядом файл
// libsodium.mjs; рабочая сборка — CommonJS, поэтому алиасим на неё.
const libsodiumWrappersCjs = new URL(
  './node_modules/libsodium-wrappers/dist/modules/libsodium-wrappers.js',
  import.meta.url,
).pathname;

export default defineConfig({
  plugins: [react()],
  base: BASE_PATH,
  resolve: {
    alias: {
      'libsodium-wrappers': libsodiumWrappersCjs,
    },
  },
});
