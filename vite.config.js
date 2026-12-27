import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  build: {
    // 把 React 运行时单独拆包：首屏与业务代码分开缓存，二次访问更快
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom']
        }
      }
    }
  },
  server: {
    port: 5173,
    // release/ 是打包产物，体积大且会被 electron-builder 锁住，不监听
    watch: {
      ignored: ['**/release/**']
    },
    proxy: {
      '/api': 'http://localhost:3000',
      '/uploads': 'http://localhost:3000'
    }
  }
})
