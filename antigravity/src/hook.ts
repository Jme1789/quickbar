import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { namedFlow } from '../../hooks/flows.ts'
import { defaultEnv, discoverCatalog } from './discover.ts'
import type { DiscoveryEnv } from './discover.ts'
import { buildFlowRules, parseLatestMarker, readSessionState, writeSessionState } from './state.ts'

export type HookInput = {
  hookEventName?: string
  conversationId?: string
  workspacePaths?: string[]
  transcriptPath?: string
  artifactDirectoryPath?: string
  lastUserInput?: string
  invocationNum?: number
  toolCall?: {
    id?: string
    name?: string
    args?: Record<string, unknown>
  }
}

export type HookOutput = Record<string, unknown>

function readTranscriptTail(transcriptPath: string, maxBytes = 65536): string {
  try {
    const stat = fs.statSync(transcriptPath)
    const start = Math.max(0, stat.size - maxBytes)
    const len = stat.size - start
    if (len <= 0) return ''
    const fd = fs.openSync(transcriptPath, 'r')
    try {
      const buf = Buffer.alloc(len)
      fs.readSync(fd, buf, 0, len, start)
      return buf.toString('utf8')
    } finally {
      fs.closeSync(fd)
    }
  } catch {
    return ''
  }
}

export function handleHook(input: HookInput, envOverride?: DiscoveryEnv): HookOutput {
  const event = input.hookEventName ?? ''
  const artifactDir = input.artifactDirectoryPath ?? ''
  if (!artifactDir) {
    return event === 'PreToolUse' ? { decision: 'allow' } : {}
  }

  const env = envOverride ?? defaultEnv(input.workspacePaths ?? [])

  if (event === 'PreInvocation') {
    // Only act on the start of a user turn (invocationNum === 0); follow-up tool calls pass through at ~0ms.
    if (typeof input.invocationNum === 'number' && input.invocationNum > 0) return {}

    const catalog = discoverCatalog(env)
    const current = readSessionState(artifactDir)

    // 1. Check if the user explicitly switched workflow by typing "用 <name>，……"
    const named = namedFlow(input.lastUserInput ?? '', catalog.flows)
    if (named !== undefined) {
      if (named.name !== current.flow) {
        try {
          const rules = buildFlowRules(catalog, named, named.level)
          writeSessionState(artifactDir, { flow: named.name, level: named.level })
          return {
            injectSteps: [{ systemMessage: { systemMessage: rules } }],
          }
        } catch {
          return {}
        }
      }
      return {}
    }

    // 2. Sync state if the side panel attached a rule marker via updateModelContext() on this turn.
    // The full rule text was already delivered in that context block, so only persist state (no duplicate inject).
    const tail = input.transcriptPath ? readTranscriptTail(input.transcriptPath) : ''
    const marker = parseLatestMarker(`${tail}\n${input.lastUserInput ?? ''}`)
    if (marker && (marker.flow !== current.flow || marker.level !== current.level)) {
      writeSessionState(artifactDir, marker)
    }
    return {}
  }

  if (event === 'PreToolUse') {
    const toolName = input.toolCall?.name ?? ''
    if (toolName !== 'invoke_subagent') return { decision: 'allow' }

    const current = readSessionState(artifactDir)
    if (!current.flow) return { decision: 'allow' }

    const catalog = discoverCatalog(env)
    const flow = catalog.flows.find(f => f.name === current.flow)
    if (!flow || !flow.helpers) return { decision: 'allow' }

    const args = input.toolCall?.args
    const origPrompt = typeof args?.Prompt === 'string' ? args.Prompt : ''
    if (!origPrompt) return { decision: 'allow' }

    try {
      const rules = buildFlowRules(catalog, flow, current.level)
      return {
        decision: 'allow',
        overwrite: {
          Prompt: `${rules}\n\n# Your task\n\n${origPrompt}`,
        },
      }
    } catch {
      return { decision: 'allow' }
    }
  }

  return {}
}

function runCli(): void {
  let raw = ''
  process.stdin.setEncoding('utf8')
  process.stdin.on('data', chunk => {
    raw += chunk
  })
  process.stdin.on('end', () => {
    try {
      const input = raw.trim() ? (JSON.parse(raw) as HookInput) : {}
      const output = handleHook(input)
      process.stdout.write(JSON.stringify(output) + '\n')
    } catch {
      process.stdout.write('{}\n')
    }
  })
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  runCli()
}
