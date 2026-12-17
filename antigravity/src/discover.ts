import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { byKind, foundFlows, parseFlow, skillText, withCommands } from '../../hooks/flows.ts'
import type { Command, Flow } from '../../hooks/flows.ts'

export type DiscoveryEnv = {
  geminiConfigDir: string
  quickbarDir: string
  workspaceDirs: string[]
}

export type DiscoveredCatalog = {
  commands: Command[]
  flows: Flow[]
  skillPaths: Map<string, string>
  errors: string[]
}

export function defaultEnv(workspaceDirs: string[] = []): DiscoveryEnv {
  const geminiConfigDir = process.env.QUICKBAR_GEMINI_DIR ?? path.join(os.homedir(), '.gemini', 'config')
  const quickbarDir = process.env.QUICKBAR_AGY_DIR ?? path.join(geminiConfigDir, 'quickbar')
  return { geminiConfigDir, quickbarDir, workspaceDirs }
}

function readJsonSafe(file: string): unknown {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  } catch {
    return undefined
  }
}

// Parse leading YAML frontmatter's name and description without pulling in a YAML dependency.
export function parseFrontmatter(markdown: string): { name: string; description: string } {
  const m = markdown.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/)
  if (!m) return { name: '', description: '' }
  const lines = m[1].split(/\r?\n/)
  let name = ''
  let description = ''
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    const kv = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/)
    if (!kv) continue
    const key = kv[1]
    const raw = kv[2].trim()
    let val = raw
    if (raw === '>' || raw === '>-' || raw === '|' || raw === '|-') {
      const parts: string[] = []
      while (i + 1 < lines.length && /^[ \t]+/.test(lines[i + 1])) {
        parts.push(lines[++i].trim())
      }
      val = parts.join(' ')
    } else if ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'"))) {
      val = raw.slice(1, -1)
    }
    if (key === 'name') name = val.trim()
    else if (key === 'description') description = val.trim()
  }
  return { name, description }
}

function listDirs(dir: string): string[] {
  if (!fs.existsSync(dir)) return []
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .map(d => d.name)
    .sort()
}

function disabledMap(geminiConfigDir: string): Record<string, boolean> {
  const cfg = readJsonSafe(path.join(geminiConfigDir, 'config.json')) as
    | { plugins?: Record<string, { enabled?: boolean }> }
    | undefined
  const out: Record<string, boolean> = {}
  for (const [dir, entry] of Object.entries(cfg?.plugins ?? {})) {
    if (typeof entry?.enabled === 'boolean') out[dir] = !entry.enabled
  }
  return out
}

function collectSkillsFromDir(
  skillsRoot: string,
  owner: { source: 'user' | 'plugin'; plugin?: string },
  commands: Command[],
  skillPaths: Map<string, string>,
): void {
  for (const folder of listDirs(skillsRoot)) {
    const skillFile = path.join(skillsRoot, folder, 'SKILL.md')
    if (!fs.existsSync(skillFile)) continue
    const raw = fs.readFileSync(skillFile, 'utf8')
    const fm = parseFrontmatter(raw)
    const skillName = fm.name || folder
    const fullName = owner.plugin ? `${owner.plugin}:${skillName}` : skillName
    commands.push({
      name: fullName,
      description: fm.description || skillName,
      source: owner.source,
      ...(owner.plugin ? { plugin: owner.plugin } : {}),
    })
    skillPaths.set(fullName, skillFile)
    if (owner.plugin) {
      skillPaths.set(`${owner.plugin}:${folder}`, skillFile)
      if (!skillPaths.has(skillName)) skillPaths.set(skillName, skillFile)
    }
  }
}

function collectPluginsFromDir(
  pluginsRoot: string,
  disabled: Record<string, boolean>,
  commands: Command[],
  skillPaths: Map<string, string>,
): void {
  for (const dirName of listDirs(pluginsRoot)) {
    const pluginDir = path.join(pluginsRoot, dirName)
    const manifestPath = path.join(pluginDir, 'plugin.json')
    if (!fs.existsSync(manifestPath)) continue
    const manifest = (readJsonSafe(manifestPath) as { name?: string; disabled?: boolean } | undefined) ?? {}
    const pluginName = (manifest.name || dirName).trim()
    if (pluginName === 'quickbar' || dirName === 'quickbar') continue
    const isDisabled = dirName in disabled ? disabled[dirName] : manifest.disabled === true
    if (isDisabled) continue
    collectSkillsFromDir(path.join(pluginDir, 'skills'), { source: 'plugin', plugin: pluginName }, commands, skillPaths)
  }
}

function readFlowDir(dir: string, errors: string[]): Flow[] {
  if (!fs.existsSync(dir)) return []
  const flows: Flow[] = []
  for (const file of fs.readdirSync(dir).filter(n => n.endsWith('.json')).sort()) {
    try {
      flows.push(parseFlow(fs.readFileSync(path.join(dir, file), 'utf8')))
    } catch (err) {
      errors.push(`工作流清单 ${file} 读不了：${String(err)}`)
    }
  }
  return flows
}

export function discoverCatalog(env: DiscoveryEnv): DiscoveredCatalog {
  const commands: Command[] = []
  const skillPaths = new Map<string, string>()
  const errors: string[] = []
  const disabled = disabledMap(env.geminiConfigDir)

  // 1. Workspace customizations first (highest priority, matching AGY precedence)
  for (const ws of env.workspaceDirs) {
    for (const rootName of ['.agents', '.agent', '_agents', '_agent']) {
      const root = path.join(ws, rootName)
      if (!fs.existsSync(root)) continue
      collectSkillsFromDir(path.join(root, 'skills'), { source: 'user' }, commands, skillPaths)
      collectPluginsFromDir(path.join(root, 'plugins'), disabled, commands, skillPaths)
    }
  }

  // 2. Global AGY customizations (~/.gemini/config)
  collectSkillsFromDir(path.join(env.geminiConfigDir, 'skills'), { source: 'user' }, commands, skillPaths)
  collectPluginsFromDir(path.join(env.geminiConfigDir, 'plugins'), disabled, commands, skillPaths)

  // Deduplicate commands by name (first discovered wins)
  const seen = new Set<string>()
  const uniqueCommands = commands.filter(c => {
    if (seen.has(c.name)) return false
    seen.add(c.name)
    return true
  })

  // 3. Layer user manifests > auto manifests > discovered plugins
  const own = readFlowDir(env.quickbarDir, errors)
  const auto = readFlowDir(path.join(env.quickbarDir, 'auto'), errors)
  const flows = byKind([...own, ...foundFlows(uniqueCommands, own, auto)].map(f => withCommands(f, uniqueCommands)))

  return { commands: uniqueCommands, flows, skillPaths, errors }
}

export function resolveSkillFile(catalog: DiscoveredCatalog, flow: Flow, runOrSkill: string): string | undefined {
  const clean = runOrSkill.replace(/^\//, '')
  const candidates = flow.plugin && !clean.includes(':') ? [`${flow.plugin}:${clean}`, clean] : [clean]
  for (const key of candidates) {
    const file = catalog.skillPaths.get(key)
    if (file && fs.existsSync(file)) return file
  }
  return undefined
}

export function readSkillContent(file: string): string {
  const dir = path.dirname(file).replaceAll('\\', '/')
  return skillText(dir, fs.readFileSync(file, 'utf8'))
}
