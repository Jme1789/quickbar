import fs from 'node:fs'
import path from 'node:path'
import readline from 'node:readline'
import { fileURLToPath } from 'node:url'

import { hasRules, ownerOf, sortedFile, sortPrompt } from '../../hooks/flows.ts'
import type { Flow, Tool } from '../../hooks/flows.ts'
import { defaultEnv, discoverCatalog, resolveSkillFile } from './discover.ts'
import type { DiscoveredCatalog, DiscoveryEnv } from './discover.ts'
import { prepareContextBlocks } from './state.ts'

export const APP_URI = 'ui://quickbar/panel.html'

export type PanelTool = {
  nick: string
  run: string
  hint: string
  full?: string
  available: boolean
}

export type PanelFlow = {
  name: string
  kind: string
  about: string
  plugin?: string
  hasRules: boolean
  levels: string[]
  level: string
  helpers: boolean
  isFound: boolean
  isSorted: boolean
  groups: Record<string, PanelTool[]>
  more: PanelTool[]
}

export type CatalogSnapshot = {
  flows: PanelFlow[]
  unsorted: { name: string; commandCount: number }[]
  configDir: string
  errors: string[]
}

function toPanelTool(catalog: DiscoveredCatalog, flow: Flow, t: Tool): PanelTool {
  const available = !t.run.startsWith('/') || resolveSkillFile(catalog, flow, t.run) !== undefined
  return {
    nick: t.nick,
    run: t.run,
    hint: t.hint,
    ...(t.full ? { full: t.full } : {}),
    available,
  }
}

export function buildCatalogSnapshot(env: DiscoveryEnv): CatalogSnapshot {
  const catalog = discoverCatalog(env)
  const flows: PanelFlow[] = catalog.flows.map(f => ({
    name: f.name,
    kind: f.kind,
    about: f.about,
    ...(f.plugin ? { plugin: f.plugin } : {}),
    hasRules: hasRules(f) && (f.rulesSkill === undefined || resolveSkillFile(catalog, f, f.rulesSkill) !== undefined),
    levels: f.levels,
    level: f.level,
    helpers: f.helpers,
    isFound: f.isFound === true,
    isSorted: f.isSorted === true,
    groups: Object.fromEntries(
      Object.entries(f.groups).map(([g, list]) => [g, list.map(t => toPanelTool(catalog, f, t))]),
    ),
    more: f.more.map(t => toPanelTool(catalog, f, t)),
  }))

  const unsorted = catalog.flows
    .filter(f => f.isFound && !f.isSorted)
    .map(f => ({
      name: f.name,
      commandCount: catalog.commands.filter(c => ownerOf(c) === f.name).length,
    }))

  return { flows, unsorted, configDir: env.quickbarDir, errors: catalog.errors }
}

type JsonRpcRequest = {
  jsonrpc?: string
  id?: string | number | null
  method: string
  params?: Record<string, unknown>
}

export function createRpcHandler(opts: { env?: DiscoveryEnv; panelHtmlPath: string }) {
  const getEnv = (workspacePath?: string) => {
    if (opts.env) return opts.env
    const ws = workspacePath ? [workspacePath] : process.env.QUICKBAR_WORKSPACE ? [process.env.QUICKBAR_WORKSPACE] : []
    return defaultEnv(ws)
  }

  const tools = [
    {
      name: 'open_quickbar',
      title: 'QuickBar',
      description: 'Open the QuickBar side panel to switch conversation rules and attach one-shot workflow tools.',
      inputSchema: {
        type: 'object',
        properties: {
          workspacePath: { type: 'string', description: 'Optional workspace root path for discovering project skills.' },
        },
      },
      _meta: {
        ui: { resourceUri: APP_URI },
        'com.google.antigravity/ui': {
          entrypoints: [{ type: 'aux_pane', title: 'QuickBar' }],
        },
      },
    },
    {
      name: 'quickbar_catalog',
      title: 'QuickBar Catalog',
      description: 'Reload workflows, plugins, and skills for the QuickBar panel.',
      inputSchema: {
        type: 'object',
        properties: {
          workspacePath: { type: 'string' },
        },
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    {
      name: 'quickbar_prepare_context',
      title: 'Prepare QuickBar Context',
      description: 'Build rule and one-shot tool context blocks for the next message.',
      inputSchema: {
        type: 'object',
        properties: {
          flow: { type: 'string' },
          level: { type: 'string' },
          picked: { type: 'array', items: { type: 'string' } },
          workspacePath: { type: 'string' },
        },
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    {
      name: 'quickbar_sort_prompt',
      title: 'Build Auto-Sort Prompts',
      description: 'Generate prompts to auto-sort unsorted plugins into QuickBar groups.',
      inputSchema: {
        type: 'object',
        properties: {
          owner: { type: 'string' },
          workspacePath: { type: 'string' },
        },
      },
      _meta: { ui: { visibility: ['app'] } },
    },
    {
      name: 'quickbar_save_auto',
      title: 'Save Auto-Sorted QuickBar File',
      description: 'Validate and save an auto-sorted workflow JSON file under ~/.gemini/config/quickbar/auto/.',
      inputSchema: {
        type: 'object',
        required: ['owner', 'answerJson'],
        properties: {
          owner: { type: 'string', description: 'Plugin or owner name being sorted.' },
          answerJson: { type: 'string', description: 'JSON string matching QuickBar sort schema.' },
        },
      },
      _meta: { ui: { visibility: ['model', 'app'] } },
    },
  ]

  function readPanelHtml(): string {
    const override = process.env.QUICKBAR_PANEL_HTML
    const file = override && fs.existsSync(override) ? override : opts.panelHtmlPath
    if (!fs.existsSync(file)) {
      throw new Error(`Panel HTML missing at ${file}`)
    }
    return fs.readFileSync(file, 'utf8')
  }

  return function handleRequest(req: JsonRpcRequest): Record<string, unknown> | null {
    // Notifications have no id and expect no reply.
    if (req.id === undefined) return null

    const ok = (result: unknown) => ({ jsonrpc: '2.0', id: req.id, result })
    const err = (code: number, message: string) => ({ jsonrpc: '2.0', id: req.id, error: { code, message } })

    try {
      if (req.method === 'initialize') {
        const protocolVersion =
          typeof req.params?.protocolVersion === 'string' ? req.params.protocolVersion : '2025-03-26'
        return ok({
          protocolVersion,
          capabilities: { tools: {}, resources: {} },
          serverInfo: { name: 'quickbar', version: '0.4.2' },
        })
      }

      if (req.method === 'ping') return ok({})

      if (req.method === 'tools/list') return ok({ tools })

      if (req.method === 'resources/list') {
        return ok({
          resources: [
            {
              uri: APP_URI,
              name: 'QuickBar Panel',
              mimeType: 'text/html;profile=mcp-app',
              _meta: { ui: { prefersBorder: false } },
            },
          ],
        })
      }

      if (req.method === 'resources/read') {
        const uri = typeof req.params?.uri === 'string' ? req.params.uri : ''
        if (uri !== APP_URI) return err(-32602, `Unknown resource URI: ${uri}`)
        return ok({
          contents: [
            {
              uri: APP_URI,
              mimeType: 'text/html;profile=mcp-app',
              text: readPanelHtml(),
            },
          ],
        })
      }

      if (req.method === 'tools/call') {
        const name = typeof req.params?.name === 'string' ? req.params.name : ''
        const args = (typeof req.params?.arguments === 'object' && req.params.arguments !== null
          ? req.params.arguments
          : {}) as Record<string, unknown>
        const ws = typeof args.workspacePath === 'string' ? args.workspacePath : undefined
        const env = getEnv(ws)

        if (name === 'open_quickbar' || name === 'quickbar_catalog') {
          const snapshot = buildCatalogSnapshot(env)
          return ok({
            content: [
              {
                type: 'text',
                text: `QuickBar loaded ${snapshot.flows.length} workflow(s) (${snapshot.unsorted.length} unsorted).`,
              },
            ],
            structuredContent: snapshot,
          })
        }

        if (name === 'quickbar_prepare_context') {
          const catalog = discoverCatalog(env)
          const res = prepareContextBlocks(catalog, {
            flow: typeof args.flow === 'string' ? args.flow : undefined,
            level: typeof args.level === 'string' ? args.level : undefined,
            picked: Array.isArray(args.picked) ? args.picked.filter((x): x is string => typeof x === 'string') : [],
          })
          return ok({
            content: [{ type: 'text', text: `Prepared ${res.blocks.length} context block(s).` }],
            structuredContent: res,
          })
        }

        if (name === 'quickbar_sort_prompt') {
          const catalog = discoverCatalog(env)
          const targetOwner = typeof args.owner === 'string' && args.owner !== '' ? args.owner : undefined
          const todo = catalog.flows.filter(f => f.isFound && !f.isSorted && (!targetOwner || f.name === targetOwner))
          const tasks = todo.map(f => {
            const own = catalog.commands.filter(c => ownerOf(c) === f.name)
            return { owner: f.name, prompt: sortPrompt(f.name, own, 'Antigravity') }
          })
          return ok({
            content: [{ type: 'text', text: `Prepared ${tasks.length} auto-sort task(s).` }],
            structuredContent: { tasks },
          })
        }

        if (name === 'quickbar_save_auto') {
          const owner = typeof args.owner === 'string' ? args.owner.trim() : ''
          const answerJson =
            typeof args.answerJson === 'string'
              ? args.answerJson
              : typeof args.answerJson === 'object' && args.answerJson !== null
                ? JSON.stringify(args.answerJson)
                : ''
          if (!owner || /[\\/:*?"<>|]/.test(owner)) {
            return ok({ isError: true, content: [{ type: 'text', text: `Invalid owner name: ${owner}` }] })
          }
          const catalog = discoverCatalog(env)
          const own = catalog.commands.filter(c => ownerOf(c) === owner)
          if (own.length === 0) {
            return ok({ isError: true, content: [{ type: 'text', text: `No installed commands found for ${owner}` }] })
          }
          const jsonText = sortedFile(owner, own, answerJson)
          const autoDir = path.join(env.quickbarDir, 'auto')
          fs.mkdirSync(autoDir, { recursive: true })
          const outFile = path.join(autoDir, `${owner}.json`)
          fs.writeFileSync(outFile, jsonText, 'utf8')
          return ok({
            content: [{ type: 'text', text: `Saved auto-sorted workflow to ${outFile}` }],
            structuredContent: { owner, file: outFile },
          })
        }

        return err(-32601, `Unknown tool: ${name}`)
      }

      return err(-32601, `Method not found: ${req.method}`)
    } catch (e) {
      return err(-32603, String(e))
    }
  }
}

export function startStdioServer(panelHtmlPath: string): void {
  const handle = createRpcHandler({ panelHtmlPath })
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity })
  rl.on('line', line => {
    const trimmed = line.trim()
    if (!trimmed) return
    let req: JsonRpcRequest
    try {
      req = JSON.parse(trimmed) as JsonRpcRequest
    } catch {
      process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }) + '\n')
      return
    }
    const res = handle(req)
    if (res !== null) {
      process.stdout.write(JSON.stringify(res) + '\n')
    }
  })
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  const here = path.dirname(fileURLToPath(import.meta.url))
  const defaultHtml = fs.existsSync(path.join(here, 'panel.html'))
    ? path.join(here, 'panel.html')
    : path.resolve(here, '..', 'dist', 'panel.html')
  startStdioServer(defaultHtml)
}
