// Makes the one file to send to someone, then installs it from that file into an empty settings folder and uses it there.
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { copyPlugin, out, root, run } from './engine.mjs'
import { newcomer } from './session.mjs'

// Windows and macOS both ship a tar that writes zip files.
const tar = (cwd, ...args) => execFileSync(process.platform === 'win32' ? path.join(process.env.SystemRoot, 'System32/tar.exe') : 'tar', args, { cwd })
const PRIVATE = [
  ['a key or token', /\b(sk-[\w-]{16,}|gh[pousr]_\w{20,}|AKIA\w{16}|xox[abp]-[\w-]{10,}|-----BEGIN [A-Z ]*PRIVATE KEY)/],
  ['a path of this computer', /[A-Za-z]:[\\/]+(Users|Projects)\b|\/(Users|home)\/\w+/],
  ['the user name', new RegExp(`\\b${os.userInfo().username}\\b`, 'i')],
  ['an e-mail address', /[\w.+-]+@[\w-]+\.[a-z]{2,}/i],
]

// The plugins this computer's own workflow files are about: the package is for someone with other ones.
function ownPlugins() {
  const dir = path.join(process.env.CLAUDE_CONFIG_DIR ?? path.join(os.homedir(), '.claude'), 'quickbar')
  if (!fs.existsSync(dir)) return []
  const files = fs.readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.json'))
  return files.flatMap(f => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).plugin ?? [])
}

export async function pack() {
  const { version } = JSON.parse(fs.readFileSync(path.join(root, '.claude-plugin/plugin.json'), 'utf8'))
  const stage = path.join(out, 'package')
  copyPlugin(stage)
  for (const f of ['README.md', 'INSTALL.md', 'LICENSE', 'docs/workflow-file.md', 'assets']) {
    if (fs.existsSync(path.join(root, f))) fs.cpSync(path.join(root, f), path.join(stage, f), { recursive: true })
  }

  const names = fs
    .readdirSync(stage, { recursive: true, withFileTypes: true })
    .filter(f => f.isFile())
    .map(f => path.relative(stage, path.join(f.parentPath, f.name)).replaceAll('\\', '/'))
  const problems = names.filter(n => !n.endsWith('.png')).flatMap(n => {
    const text = fs.readFileSync(path.join(stage, n), 'utf8')
    const own = ownPlugins().filter(p => text.toLowerCase().includes(p.toLowerCase()))
    return [...PRIVATE.filter(([, found]) => found.test(text)).map(([what]) => what), ...own].map(what => `${n} holds ${what}`)
  })
  const check = run(['plugin', 'validate', stage])
  if (!check.ok) problems.push(check.text)
  if (problems.length > 0) return { problems }

  const file = path.join(out, `quickbar-${version}.zip`)
  fs.rmSync(file, { force: true })
  tar(stage, '-a', '-cf', file, ...fs.readdirSync(stage))
  const unpacked = path.join(out, 'unpacked')
  fs.rmSync(unpacked, { recursive: true, force: true })
  fs.mkdirSync(unpacked)
  tar(unpacked, '-xf', file)
  return { problems: await newcomer(unpacked), file, names }
}
