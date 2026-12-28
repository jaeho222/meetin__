import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

export default defineConfig({
  plugins: [react()],
  server: {
    // 화면(5173)이 /api로 보낸 요청을 서버(8000)로 넘긴다
    proxy: { '/api': process.env.API_TARGET ?? 'http://127.0.0.1:8000' },
    watch: { usePolling: process.env.USE_POLLING === 'true' },
  },
})
