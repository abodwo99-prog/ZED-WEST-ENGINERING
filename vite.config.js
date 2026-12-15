import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { resolve } from 'path'

// ثلاث صفحات في ريبو واحد:
//   /           شاشة اختيار القسم
//   /paid/      الخدمات المدفوعة (Supabase الأول)
//   /building/  المباني والصيانة العامة (Supabase التاني)
// base: './' عشان الموقع يشتغل على GitHub Pages تحت أي اسم ريبو
export default defineConfig({
  plugins: [react()],
  base: './',
  server: { port: 5173 },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        paid: resolve(__dirname, 'paid/index.html'),
        building: resolve(__dirname, 'building/index.html'),
      },
    },
  },
})
