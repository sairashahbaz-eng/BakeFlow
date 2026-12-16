import { rmSync } from 'node:fs'
import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { cloudflare } from '@cloudflare/vite-plugin'

function stripBuildSecrets(): Plugin {
  return {
    name: 'strip-build-secrets',
    apply: 'build',
    closeBundle() {
      rmSync(resolve(__dirname, 'dist/bakeflow_app/.dev.vars'), { force: true })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), cloudflare(), stripBuildSecrets()],
})
