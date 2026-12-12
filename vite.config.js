import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

// `npm run dev:vr` serves over HTTPS on the LAN so a Quest on the same Wi-Fi can open it.
export default defineConfig(({ mode }) => ({
  base: './', // works at a sub-path such as user.github.io/beringin/
  plugins: mode === 'vr' ? [basicSsl()] : [],
  server: { host: mode === 'vr' ? true : 'localhost', port: 5173 },
  build: { target: 'es2022', chunkSizeWarningLimit: 1200 },
  esbuild: { target: 'es2022' },
  optimizeDeps: { esbuildOptions: { target: 'es2022' } },
}));
