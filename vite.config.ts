import { defineConfig, loadEnv } from 'vite'
import vue from '@vitejs/plugin-vue'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const backendUrl = env.VITE_BACKEND_URL || 'http://localhost:8080'
  console.log('当前代理目标地址:', backendUrl)

  return {
    plugins: [vue()],
    
    server: {
      host: '127.0.0.1',
      proxy: {
        '/api/quant': {
          target: env.VITE_QUANT_BACKEND_URL || 'http://localhost:8000',
          changeOrigin: true,
          secure: false,
        },
        '/api': {
          target: backendUrl,
          changeOrigin: true,
          secure: mode !== 'development'
        },
        '/v2': {
          target: backendUrl,
          changeOrigin: true,
          secure: mode !== 'development'
        },
        '/rss': {
          target: backendUrl,
          changeOrigin: true,
          secure: mode !== 'development'
        },
        '/sitemap.xml': {
          target: backendUrl,
          changeOrigin: true,
          secure: mode !== 'development'
        }
      }
    },

    build: {
      sourcemap: false,
      minify: 'esbuild',
      target: 'es2018',
      cssCodeSplit: true,
      esbuildOptions: {
        drop: mode !== 'development' ? ['console', 'debugger'] : [],
        legalComments: 'none',
      },
      rollupOptions: {
        output: {
          manualChunks: {
            'vue-vendor': ['vue', 'vue-router'],
            'echarts-vendor': ['echarts'],
            'editor-vendor': ['@tiptap/vue-3', '@tiptap/starter-kit'],
            'icons-vendor': ['lucide-vue-next'],
          },
        },
      },
    },
  }
})