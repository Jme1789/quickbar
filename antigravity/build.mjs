import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import * as esbuild from 'esbuild'

const root = path.dirname(fileURLToPath(import.meta.url))
const dist = path.join(root, 'dist')
fs.mkdirSync(dist, { recursive: true })

// 1. Bundle Node.js server and hook into standalone ESM files (zero runtime node_modules needed in installed plugin)
await esbuild.build({
  entryPoints: {
    server: path.join(root, 'src', 'server.ts'),
    hook: path.join(root, 'src', 'hook.ts'),
  },
  outdir: dist,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  outExtension: { '.js': '.mjs' },
  logLevel: 'info',
})

// 2. Bundle MCP App UI script and inline into self-contained panel.html (strict CSP safe)
const uiBundle = await esbuild.build({
  entryPoints: [path.join(root, 'src', 'ui', 'app.ts')],
  bundle: true,
  platform: 'browser',
  target: 'es2022',
  format: 'iife',
  write: false,
  minify: true,
})

const jsCode = uiBundle.outputFiles[0].text.replaceAll('</script>', '<\\/script>')
const template = fs.readFileSync(path.join(root, 'src', 'ui', 'template.html'), 'utf8')
const html = template.replace('<!--APP_SCRIPT-->', () => `<script>\n${jsCode}\n</script>`)
fs.writeFileSync(path.join(dist, 'panel.html'), html, 'utf8')
console.log(`built: ${path.join(dist, 'panel.html')} (${(Buffer.byteLength(html, 'utf8') / 1024).toFixed(1)} KB)`)
