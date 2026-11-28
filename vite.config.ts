import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// Runs api/inspect.ts inside the dev server so `npm run dev` works without the Vercel CLI
function devApi(): Plugin {
  return {
    name: 'devtruth-api',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/api/inspect', async (req, res) => {
        const mod = await server.ssrLoadModule('/api/inspect.ts');
        await mod.default(req, res);
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), devApi()],
});
