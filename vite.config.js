import { defineConfig } from 'vite'
import { fileURLToPath, URL } from 'node:url'
import { cpSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const publicRoot = fileURLToPath(new URL('./public', import.meta.url))

export default defineConfig({
  plugins: [
    {
      name: 'portable-public-assets',
      apply: 'build',
      writeBundle(options) {
        // Local review libraries and camera excerpts are development-only assets.
        for (const name of readdirSync(publicRoot)) {
          if (name !== 'motion-local')
            cpSync(join(publicRoot, name), join(options.dir, name), { recursive: true })
        }
      },
    },
  ],
  build: {
    copyPublicDir: false,
    rollupOptions: {
      input: {
        game: fileURLToPath(new URL('./index.html', import.meta.url)),
        motion: fileURLToPath(new URL('./motion.html', import.meta.url)),
      },
    },
  },
})
