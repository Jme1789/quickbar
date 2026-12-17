import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'

import { discoverCatalog, parseFrontmatter } from './discover.ts'
import type { DiscoveryEnv } from './discover.ts'
import { handleHook } from './hook.ts'
import { createRpcHandler } from './server.ts'
import { parseLatestMarker, prepareContextBlocks, readSessionState } from './state.ts'

function makeFixture(): { root: string; env: DiscoveryEnv; artifactDir: string; panelHtml: string } {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'quickbar-agy-test-'))
  const geminiConfigDir = path.join(root, 'gemini-config')
  const quickbarDir = path.join(geminiConfigDir, 'quickbar')
  const workspaceDir = path.join(root, 'workspace')
  const artifactDir = path.join(root, 'artifacts')
  const panelHtml = path.join(root, 'panel.html')

  fs.mkdirSync(path.join(geminiConfigDir, 'plugins', 'alpha', 'skills', 'alpha'), { recursive: true })
  fs.mkdirSync(path.join(geminiConfigDir, 'plugins', 'alpha', 'skills', 'alpha-check'), { recursive: true })
  fs.mkdirSync(path.join(geminiConfigDir, 'plugins', 'off-plugin', 'skills', 'off-skill'), { recursive: true })
  fs.mkdirSync(path.join(geminiConfigDir, 'plugins', 'unlisted', 'skills', 'zap'), { recursive: true })
  fs.mkdirSync(path.join(workspaceDir, '.agents', 'skills', 'local-note'), { recursive: true })
  fs.mkdirSync(path.join(quickbarDir, 'auto'), { recursive: true })
  fs.mkdirSync(artifactDir, { recursive: true })

  fs.writeFileSync(path.join(geminiConfigDir, 'config.json'), JSON.stringify({ plugins: { 'off-plugin': { enabled: false } } }))
  fs.writeFileSync(path.join(geminiConfigDir, 'plugins', 'alpha', 'plugin.json'), JSON.stringify({ name: 'alpha' }))
  fs.writeFileSync(
    path.join(geminiConfigDir, 'plugins', 'alpha', 'skills', 'alpha', 'SKILL.md'),
    '---\nname: alpha\ndescription: >-\n  Standing rules for alpha.\n---\n\nAlways keep diffs tiny.\n',
  )
  fs.writeFileSync(
    path.join(geminiConfigDir, 'plugins', 'alpha', 'skills', 'alpha-check', 'SKILL.md'),
    '---\nname: alpha-check\ndescription: Check the current diff.\n---\n\nInspect every changed line.\n',
  )
  fs.writeFileSync(path.join(geminiConfigDir, 'plugins', 'off-plugin', 'plugin.json'), JSON.stringify({ name: 'off-plugin' }))
  fs.writeFileSync(
    path.join(geminiConfigDir, 'plugins', 'off-plugin', 'skills', 'off-skill', 'SKILL.md'),
    '---\nname: off-skill\ndescription: Should be ignored.\n---\n\nIgnored.\n',
  )
  fs.writeFileSync(path.join(geminiConfigDir, 'plugins', 'unlisted', 'plugin.json'), JSON.stringify({ name: 'unlisted' }))
  fs.writeFileSync(
    path.join(geminiConfigDir, 'plugins', 'unlisted', 'skills', 'zap', 'SKILL.md'),
    '---\nname: zap\ndescription: Fast utility.\n---\n\nDo zap.\n',
  )
  fs.writeFileSync(
    path.join(workspaceDir, '.agents', 'skills', 'local-note', 'SKILL.md'),
    '---\nname: local-note\ndescription: Project skill.\n---\n\nWrite a short note.\n',
  )

  fs.writeFileSync(
    path.join(quickbarDir, 'alpha.json'),
    JSON.stringify({
      name: 'alpha',
      kind: 'Code',
      about: '精简改动',
      plugin: 'alpha',
      rulesSkill: 'alpha',
      levels: ['lite', 'full'],
      level: 'full',
      helpers: true,
      tools: {
        Inspect: [
          ['挑刺', '/alpha-check', '查改动'],
          ['口令', '只输出结论，不要寒暄。', '附一段话'],
        ],
      },
    }),
  )
  fs.writeFileSync(panelHtml, '<!doctype html><html><body>QuickBar Test</body></html>')

  return {
    root,
    env: { geminiConfigDir, quickbarDir, workspaceDirs: [workspaceDir] },
    artifactDir,
    panelHtml,
  }
}

test('parseFrontmatter reads single-line and folded descriptions', () => {
  const fm = parseFrontmatter('---\nname: demo\ndescription: >-\n  First line\n  second line\n---\nbody')
  assert.equal(fm.name, 'demo')
  assert.equal(fm.description, 'First line second line')
})

test('discoverCatalog layers manifests over discovered plugins and skips disabled plugins', () => {
  const { root, env } = makeFixture()
  try {
    const cat = discoverCatalog(env)
    assert.deepEqual(cat.errors, [])
    const names = cat.flows.map(f => f.name)
    assert.ok(names.includes('alpha'))
    assert.ok(names.includes('unlisted'))
    assert.ok(names.includes('我的技能'))
    assert.ok(!names.includes('off-plugin'))
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('prepareContextBlocks builds rule marker + one-shot tool blocks', () => {
  const { root, env } = makeFixture()
  try {
    const cat = discoverCatalog(env)
    const res = prepareContextBlocks(cat, {
      flow: 'alpha',
      level: 'lite',
      picked: ['/alpha-check', '只输出结论，不要寒暄。'],
    })
    assert.deepEqual(res.errors, [])
    assert.equal(res.blocks.length, 3)
    assert.equal(res.blocks[0].label, '规则: alpha lite')
    assert.match(res.blocks[0].text, /Always keep diffs tiny/)
    assert.match(res.blocks[0].text, /Current alpha level: lite/)
    assert.deepEqual(parseLatestMarker(res.blocks[0].text), { flow: 'alpha', level: 'lite' })
    assert.equal(res.blocks[1].label, '挑刺 /alpha-check')
    assert.match(res.blocks[1].text, /Inspect every changed line/)
    assert.equal(res.blocks[2].label, '口令')
    assert.match(res.blocks[2].text, /只输出结论/)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('handleHook injects rules on namedFlow, skips invocationNum>0, and propagates to subagents', () => {
  const { root, env, artifactDir } = makeFixture()
  try {
    // 1. Named flow at start of user turn
    const r1 = handleHook(
      {
        hookEventName: 'PreInvocation',
        invocationNum: 0,
        artifactDirectoryPath: artifactDir,
        lastUserInput: '用 alpha，帮我检查一下',
      },
      env,
    )
    assert.ok(Array.isArray(r1.injectSteps))
    assert.equal((r1.injectSteps as { systemMessage: { systemMessage: string } }[]).length, 1)
    assert.match(
      (r1.injectSteps as { systemMessage: { systemMessage: string } }[])[0].systemMessage.systemMessage,
      /Always keep diffs tiny/,
    )
    assert.deepEqual(readSessionState(artifactDir), { flow: 'alpha', level: 'full' })

    // 2. Follow-up model call in same turn does nothing
    const r2 = handleHook(
      {
        hookEventName: 'PreInvocation',
        invocationNum: 1,
        artifactDirectoryPath: artifactDir,
        lastUserInput: '用 alpha，帮我检查一下',
      },
      env,
    )
    assert.deepEqual(r2, {})

    // 3. PreToolUse for invoke_subagent overwrites Prompt when helpers: true
    const r3 = handleHook(
      {
        hookEventName: 'PreToolUse',
        artifactDirectoryPath: artifactDir,
        toolCall: { id: 't1', name: 'invoke_subagent', args: { Prompt: 'Review file X' } },
      },
      env,
    )
    assert.equal(r3.decision, 'allow')
    const overwrite = r3.overwrite as { Prompt: string }
    assert.match(overwrite.Prompt, /Always keep diffs tiny/)
    assert.match(overwrite.Prompt, /# Your task\n\nReview file X$/)

    // 4. Panel off marker in transcript clears state
    const transcript = path.join(root, 'transcript.jsonl')
    fs.writeFileSync(transcript, '{"text":"<!-- quickbar:set flow=off level= -->"}\n')
    const r4 = handleHook(
      {
        hookEventName: 'PreInvocation',
        invocationNum: 0,
        artifactDirectoryPath: artifactDir,
        transcriptPath: transcript,
        lastUserInput: '继续聊',
      },
      env,
    )
    assert.deepEqual(r4, {})
    assert.deepEqual(readSessionState(artifactDir), { flow: '', level: '' })
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test('MCP RPC handler serves tools, ui resource, prepare_context, and save_auto', () => {
  const { root, env, panelHtml } = makeFixture()
  try {
    const rpc = createRpcHandler({ env, panelHtmlPath: panelHtml })

    const init = rpc({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } }) as {
      result: { capabilities: { tools: object; resources: object } }
    }
    assert.ok(init.result.capabilities.tools)
    assert.ok(init.result.capabilities.resources)

    const tools = rpc({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) as {
      result: { tools: { name: string; _meta?: Record<string, unknown> }[] }
    }
    const openTool = tools.result.tools.find(t => t.name === 'open_quickbar')
    assert.ok(openTool)
    assert.deepEqual(openTool._meta?.['com.google.antigravity/ui'], {
      entrypoints: [{ type: 'aux_pane', title: 'QuickBar' }],
    })

    const res = rpc({ jsonrpc: '2.0', id: 3, method: 'resources/read', params: { uri: 'ui://quickbar/panel.html' } }) as {
      result: { contents: { mimeType: string; text: string }[] }
    }
    assert.equal(res.result.contents[0].mimeType, 'text/html;profile=mcp-app')
    assert.match(res.result.contents[0].text, /QuickBar Test/)

    const saved = rpc({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/call',
      params: {
        name: 'quickbar_save_auto',
        arguments: {
          owner: 'unlisted',
          answerJson: JSON.stringify({
            kind: 'Tools',
            about: '测试工具',
            rules: '',
            groups: [{ name: 'Run', tools: [{ run: '/unlisted:zap', nick: '闪电', hint: '快速执行' }] }],
          }),
        },
      },
    }) as { result: { structuredContent: { file: string } } }
    assert.ok(fs.existsSync(saved.result.structuredContent.file))

    const cat = rpc({
      jsonrpc: '2.0',
      id: 5,
      method: 'tools/call',
      params: { name: 'quickbar_catalog', arguments: {} },
    }) as { result: { structuredContent: { unsorted: unknown[]; flows: { name: string; isSorted: boolean }[] } } }
    assert.equal(cat.result.structuredContent.flows.find(f => f.name === 'unlisted')?.isSorted, true)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
