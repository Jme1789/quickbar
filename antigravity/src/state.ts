import fs from 'node:fs'
import path from 'node:path'

import { hasRules, levelOf, rulesText, toolsOf, toolsText } from '../../hooks/flows.ts'
import type { Flow, Tool } from '../../hooks/flows.ts'
import { readSkillContent, resolveSkillFile } from './discover.ts'
import type { DiscoveredCatalog } from './discover.ts'

export type SessionRuleState = {
  flow: string
  level: string
}

export type ContextBlock = {
  label: string
  text: string
}

const MARKER_RE = /<!--\s*quickbar:set\s+flow=([^\s]*)\s+level=([^\s]*)\s*-->/g

export function formatMarker(flow: string, level: string): string {
  return `<!-- quickbar:set flow=${encodeURIComponent(flow)} level=${encodeURIComponent(level)} -->`
}

export function parseLatestMarker(text: string): SessionRuleState | undefined {
  let match: RegExpExecArray | null = null
  let last: RegExpExecArray | null = null
  MARKER_RE.lastIndex = 0
  while ((match = MARKER_RE.exec(text)) !== null) last = match
  if (!last) return undefined
  const flow = decodeURIComponent(last[1] ?? '')
  const level = decodeURIComponent(last[2] ?? '')
  return { flow: flow === 'off' ? '' : flow, level: flow === 'off' ? '' : level }
}

export function stateFilePath(artifactDirectoryPath: string): string {
  return path.join(artifactDirectoryPath, 'scratch', '.quickbar_state.json')
}

export function readSessionState(artifactDirectoryPath: string): SessionRuleState {
  const file = stateFilePath(artifactDirectoryPath)
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<SessionRuleState>
    return {
      flow: typeof raw.flow === 'string' ? raw.flow : '',
      level: typeof raw.level === 'string' ? raw.level : '',
    }
  } catch {
    return { flow: '', level: '' }
  }
}

export function writeSessionState(artifactDirectoryPath: string, state: SessionRuleState): void {
  const file = stateFilePath(artifactDirectoryPath)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(state, null, 2), 'utf8')
}

export function buildFlowRules(catalog: DiscoveredCatalog, flow: Flow, level: string): string {
  let skill = ''
  if (flow.rulesSkill !== undefined) {
    const file = resolveSkillFile(catalog, flow, flow.rulesSkill)
    if (!file) throw new Error(`${flow.name} 的规则技能 ${flow.rulesSkill} 未安装`)
    skill = readSkillContent(file)
  }
  return rulesText(flow, skill, level)
}

export function buildOffRules(): string {
  return [
    '# Standing rules: off',
    'The user turned off workflow rules for this conversation. Previously injected workflow rules no longer apply.',
  ].join('\n\n')
}

export function resolveToolContent(catalog: DiscoveredCatalog, flow: Flow, tool: Tool): { tool: Tool; text: string } {
  if (!tool.run.startsWith('/')) return { tool, text: tool.run }
  const file = resolveSkillFile(catalog, flow, tool.run)
  const text = file ? readSkillContent(file) : `Activate and follow skill "${tool.run.slice(1)}" for this message.`
  return { tool, text }
}

export function prepareContextBlocks(
  catalog: DiscoveredCatalog,
  req: { flow?: string; level?: string; picked?: string[] },
): { blocks: ContextBlock[]; errors: string[] } {
  const blocks: ContextBlock[] = []
  const errors: string[] = []

  if (req.flow === 'off') {
    blocks.push({
      label: '规则: 关闭',
      text: `${formatMarker('off', '')}\n\n${buildOffRules()}`,
    })
  } else if (req.flow && req.flow !== '') {
    const flow = catalog.flows.find(f => f.name === req.flow)
    if (!flow || !hasRules(flow)) {
      errors.push(`找不到带规则的工作流：${req.flow}`)
    } else {
      const level = levelOf(flow, req.level ?? '')
      try {
        const rules = buildFlowRules(catalog, flow, level)
        const label = level ? `规则: ${flow.name} ${level}` : `规则: ${flow.name}`
        blocks.push({
          label,
          text: `${formatMarker(flow.name, level)}\n\n${rules}`,
        })
      } catch (err) {
        errors.push(String(err))
      }
    }
  }

  const picked = Array.isArray(req.picked) ? req.picked : []
  if (picked.length > 0) {
    const allTools = catalog.flows.flatMap(f => toolsOf(f).map(tool => ({ f, tool })))
    for (const run of picked) {
      const hit = allTools.find(t => t.tool.run === run)
      if (!hit) {
        errors.push(`找不到工具：${run}`)
        continue
      }
      const resolved = resolveToolContent(catalog, hit.f, hit.tool)
      const label = [hit.tool.nick, hit.tool.run.startsWith('/') ? hit.tool.run : ''].filter(Boolean).join(' ') || run
      blocks.push({
        label,
        text: toolsText([resolved]),
      })
    }
  }

  return { blocks, errors }
}
