import { manusGameTuning } from './scripts/manus-tuning/vite.mjs'
import { loadEnv } from 'vite'
import { defineConfig } from 'vitest/config'

// Relative base keeps production output portable; the Session owns preview HOST/PORT.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', ['HOST', 'PORT', 'HUNYUAN'])
  const port = Number(env.PORT ?? 3000)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid PORT')
  const hunyuanTarget = (env.HUNYUAN_API_BASE || 'http://127.0.0.1:8081').replace(/\/$/, '')
  return {
    base: './',
    plugins: [
      manusGameTuning(),
      {
        name: 'hunyuan-env-key',
        configureServer(server) {
          server.middlewares.use((req, _res, next) => {
            const request = req as { url?: string; headers: Record<string, string | string[] | undefined> }
            const url = request.url ?? ''
            if (url.startsWith('/hunyuan-api') && request.headers['x-hunyuan-use-env-key'] === '1') {
              const key = env.HUNYUAN_API_KEY?.trim()
              if (key) request.headers.authorization = `Bearer ${key}`
              delete request.headers['x-hunyuan-use-env-key']
            }
            next()
          })
        },
      },
    ],
    server: {
      host: env.HOST ?? '127.0.0.1', port, strictPort: true,
      allowedHosts: ['.manuspre.computer', '.manus.computer', '.manus-asia.computer', '.manuscomputer.ai', '.manusvm.computer', 'localhost', '127.0.0.1'],
      proxy: {
        '/hunyuan-api': {
          target: hunyuanTarget,
          changeOrigin: true,
          rewrite: (path: string) => path.replace(/^\/hunyuan-api/, ''),
        },
      },
    },
    build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 4600, sourcemap: false },
    test: { environment: 'node', include: ['tests/**/*.test.{ts,mjs}'] },
  }
})
