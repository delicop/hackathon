import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // Solo en desarrollo: permite leer el video de prueba, que vive fuera de esta carpeta.
    fs: { allow: ['.', '../material', '../../material'] },
  },
})
