import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// Política de segurança só no build (no modo dev o Vite precisa de websocket para recarregar).
// O GitHub Pages não permite cabeçalhos HTTP, por isso a CSP vai em <meta>.
const CSP = [
  "default-src 'self'",
  "img-src 'self' blob: data:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self'",
  "worker-src 'self' blob:",
  'frame-src blob:',
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
].join('; ')

function csp(): Plugin {
  return {
    name: 'csp-meta',
    apply: 'build',
    transformIndexHtml: (html) => html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
  }
}

// Em produção (GitHub Pages) o site fica em https://<usuario>.github.io/<repositorio>/
// O workflow de deploy define BASE_PATH=/<repositorio>/
export default defineConfig({
  base: process.env.BASE_PATH ?? './',
  plugins: [react(), tailwindcss(), csp()],
  build: { sourcemap: false, chunkSizeWarningLimit: 1500 },
})
