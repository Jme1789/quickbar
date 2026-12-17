// node scripts/dev.mjs <test | session | hover | picture | cover | install | pack | all>
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { copyPlugin, engine, out, root, run } from './engine.mjs'
import { hover } from './hover.mjs'
import { cover } from './cover.mjs'
import { picture } from './picture.mjs'
import { pack } from './pack.mjs'
import { daily, newcomer } from './session.mjs'

const fail = text => {
  console.error(text)
  process.exit(1)
}

// The engine runs every *.test.ts below the folder it is given, so it gets a copy that holds only the plugin's own.
function test() {
  const dir = path.join(out, 'test')
  copyPlugin(dir)
  fs.cpSync(path.join(root, 'tests'), path.join(dir, 'tests'), { recursive: true })
  const tests = run(['plugin', 'test', dir])
  const summary = tests.text.match(/\d+ pass[\s\S]*?\d+ fail/)?.[0].replace(/\s+/g, ' ')
  if (!tests.ok) fail(tests.text)
  // Codex installs its own folder alone, so that folder carries a copy.
  const [own, codex] = ['hooks/flows.ts', 'codex/plugins/quickbar/flows.ts'].map(f => fs.readFileSync(path.join(root, f), 'utf8').replaceAll('\r\n', '\n'))
  if (own !== codex) fail('codex/plugins/quickbar/flows.ts differs from hooks/flows.ts: copy it again')
  const check = run(['plugin', 'validate', root])
  if (!check.ok) fail(check.text)
  console.log(`tests: ${summary}; types and manifest: ok`)
}

async function realSession() {
  const problems = [...(await daily()), ...(await newcomer())]
  if (problems.length > 0) fail(`real session:\n  ${problems.join('\n  ')}`)
  console.log('real session: ok')
}

async function pointer() {
  const { problems, checked } = await hover()
  if (problems.length > 0) fail(`pointer: ${problems.length} of ${checked} stops failed\n  ${problems.slice(0, 12).join('\n  ')}`)
  console.log(`pointer: ok, ${checked} stops`)
}

// The copy every session of this computer loads, named in ~/.claude/settings.json under env.CLAUDE_CODE_PLUGIN_DIRS.
function install() {
  const claude = process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), '.claude')
  const to = path.join(claude, 'mods/quickbar')
  copyPlugin(to)
  console.log(`installed: ${to} (new sessions use it)`)
  const settings = path.join(claude, 'settings.json')
  const dirs = fs.existsSync(settings) ? (JSON.parse(fs.readFileSync(settings, 'utf8')).env?.CLAUDE_CODE_PLUGIN_DIRS ?? '') : ''
  if (!dirs.replaceAll('\\', '/').includes('mods/quickbar')) {
    console.log(`not loaded yet: add it to env.CLAUDE_CODE_PLUGIN_DIRS in ${settings}`)
  }
}

async function package_() {
  const { problems, file, names } = await pack()
  if (problems.length > 0) fail(`package:\n  ${problems.join('\n  ')}`)
  console.log(`package: ${file}\n  ${names.join('\n  ')}`)
}

const jobs = { test: [test], session: [realSession], hover: [pointer], picture: [picture], cover: [cover], install: [test, realSession, pointer, install], pack: [test, realSession, pointer, package_], all: [test, realSession, pointer, picture] }
const chosen = jobs[process.argv[2]]
if (!chosen) fail(`node scripts/dev.mjs <${Object.keys(jobs).join(' | ')}>\nengine: ${engine()}`)
for (const job of chosen) await job()
