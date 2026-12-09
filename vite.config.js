import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base: './' عشان الموقع يشتغل على GitHub Pages تحت أي اسم ريبو
export default defineConfig({
  plugins: [react()],
  base: './',
  server: { port: 5173 }
})
