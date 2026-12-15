import { defineConfig, type Connect } from 'vite'
import react from '@vitejs/plugin-react'
import { createReadStream, statSync } from 'node:fs'
import { extname, resolve } from 'node:path'
import { pipeline } from 'node:stream'
import { fileURLToPath } from 'node:url'

const cache = fileURLToPath(new URL('./local-content/game/', import.meta.url))
const types: Record<string, string> = {
  '.json': 'application/json', '.png': 'image/png', '.ttf': 'font/ttf', '.ogg': 'audio/ogg', '.mp4': 'video/mp4',
}

// Never import a player's assets into the JS graph or Vite's public directory.
function mount({ middlewares }: { middlewares: Connect.Server }) {
  middlewares.use('/local', (req, res) => {
    const key = (req.url ?? '').split('?')[0].slice(1)
    const send = (status: number) => { res.statusCode = status; res.end() }
    if (!/^(?:(?:ui|frames|pictures|sound)\/)?[\w@-]+\.(json|png|ttf|ogg)$/.test(key) &&
        !/^video\/psyche([1-9]|[12]\d|3[0-2])\.mp4$/.test(key)) return send(404)
    if (!['GET', 'HEAD'].includes(req.method ?? '')) return send(405)
    const file = resolve(cache, key)
    const stat = statSync(file, { throwIfNoEntry: false })
    if (!stat?.isFile()) return send(404)
    res.setHeader('Content-Type', types[extname(key)])
    res.setHeader('Cache-Control', 'private, max-age=0, must-revalidate')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    const tag = '"' + stat.size + '-' + stat.mtimeMs + '"'
    res.setHeader('ETag', tag)
    if (req.headers['if-none-match'] === tag) return send(304)
    const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range ?? '')
    const start = Number(range?.[1] ?? 0)
    const end = range?.[2] ? Math.min(Number(range[2]), stat.size - 1) : stat.size - 1
    if (start > end) return send(416)
    if (range) {
      res.statusCode = 206
      res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + stat.size)
    }
    res.setHeader('Accept-Ranges', 'bytes')
    res.setHeader('Content-Length', end - start + 1)
    if (req.method === 'HEAD') return res.end()
    // Chrome cancels range requests when it pauses or switches tracks. Close the
    // file descriptor on abort as well so the next import can replace the file.
    pipeline(createReadStream(file, { start, end }), res, () => {})
  })
}

export default defineConfig({
  plugins: [react(), { name: 'local-player-content', configureServer: mount, configurePreviewServer: mount }],
  build: { rollupOptions: { external: /^\/local\// } },
  server: {
    host: '127.0.0.1',
    watch: { ignored: ['**/local-content/**', '**/.venv/**'] },
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/local-content/**', '**/.venv/**'] },
  },
})

