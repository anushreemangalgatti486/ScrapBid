import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import fs from 'fs'
import path from 'path'

const canonicalRoot = fs.realpathSync.native(__dirname)

export default defineConfig({
  root: canonicalRoot,
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(canonicalRoot, './src'),
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5002',
      },
      '/uploads': {
        target: 'http://localhost:5002',
      },
    }
  },
  build: {
    outDir: 'dist'
  }
})
