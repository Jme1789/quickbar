// node scripts/antigravity.mjs <test | build | install>
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const source = path.join(root, 'antigravity')

function runNode(args, cwd = source) {
  execFileSync(process.execPath, args, { cwd, stdio: 'inherit' })
}

function test() {
  runNode(['--test', path.join(source, 'src', 'antigravity.test.ts')])
}

function build() {
  runNode([path.join(source, 'build.mjs')])
}

function install() {
  test()
  build()
  const geminiConfig = process.env.QUICKBAR_GEMINI_DIR ?? path.join(os.homedir(), '.gemini', 'config')
  const dest = path.join(geminiConfig, 'plugins', 'quickbar')
  fs.mkdirSync(path.join(dest, 'dist'), { recursive: true })
  fs.mkdirSync(path.join(dest, 'assets'), { recursive: true })

  for (const rel of ['plugin.json', 'mcp_config.json', 'hooks.json', 'assets/logo.svg', 'dist/server.mjs', 'dist/hook.mjs', 'dist/panel.html']) {
    const src = path.join(rel.startsWith('assets/') ? root : source, rel)
    const dst = path.join(dest, rel)
    fs.copyFileSync(src, dst)
  }
  console.log(`installed Antigravity plugin: ${dest}`)
}

const cmd = process.argv[2] ?? 'install'
if (cmd === 'test') test()
else if (cmd === 'build') build()
else if (cmd === 'install') install()
else {
  console.error('Usage: node scripts/antigravity.mjs <test | build | install>')
  process.exit(1)
}
