// Finds Claude Code on this computer, and the paths every tool here uses.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
export const out = path.join(root, 'out')
export const fixtures = path.join(root, 'tests/fixtures')

const list = dir => (fs.existsSync(dir) ? fs.readdirSync(dir).map(n => path.join(dir, n)) : [])

// The desktop app keeps its own copy: …/Claude-Data/claude_*/claude-code/<version>/<hash>/claude.exe
function desktopEngines() {
  const data = path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData/Local'), 'Claude-Data')
  return list(data)
    .flatMap(d => list(path.join(d, 'claude-code')))
    .sort((a, b) => path.basename(b).localeCompare(path.basename(a), undefined, { numeric: true }))
    .flatMap(list)
    .map(d => path.join(d, 'claude.exe'))
    .filter(f => fs.existsSync(f))
}

export function engine() {
  const found = [process.env.QUICKBAR_CLAUDE, ...desktopEngines()].find(f => f && fs.existsSync(f))
  if (found) return found
  if (spawnSync('claude', ['--version'], { shell: true }).status === 0) return 'claude'
  throw new Error('Claude Code not found. Set QUICKBAR_CLAUDE to the full path of claude.exe.')
}

// Runs the engine and returns what it printed; its tests and checks use no model and no quota.
export function run(args, env = process.env) {
  const exe = engine()
  const r = spawnSync(exe, args, { encoding: 'utf8', shell: exe === 'claude', env })
  return { ok: r.status === 0, text: `${r.stdout ?? ''}${r.stderr ?? ''}` }
}

export function browser() {
  const dirs = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean)
  return dirs
    .flatMap(d => [path.join(d, 'Microsoft/Edge/Application/msedge.exe'), path.join(d, 'Google/Chrome/Application/chrome.exe')])
    .find(f => fs.existsSync(f))
}

// A copy of the plugin alone, which a script may change. The engine lays its own types in .claude-plugin/types.
export function copyPlugin(to, from = root) {
  fs.rmSync(to, { recursive: true, force: true })
  for (const part of ['.claude-plugin', 'hooks']) {
    fs.cpSync(path.join(from, part), path.join(to, part), { recursive: true, filter: f => !/[\\/]\.claude-plugin[\\/]types/.test(f) })
  }
}

