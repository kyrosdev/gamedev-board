import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Hosted on GitHub Pages under /gamedev-board/.
export default defineConfig({
  base: '/gamedev-board/',
  plugins: [react(), tailwindcss()],
})
