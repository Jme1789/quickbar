// Real Claude Code sessions with the bar in them, against a fake model on this computer: they check what each request carries.
// Each uses a settings folder of its own, so nothing of the person's is read or changed, and no quota is spent.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { copyPlugin, engine, fixtures, out, root, run as runEngine } from './engine.mjs'

// `after` stands in for clicks once the answer is in. `rules` is what the system prompt must hold, `message` what this message must.
const DAILY = [
  { send: 'one', rules: [], message: [], after: "await choose($, 'alpha', 'full')" },
  {
    send: 'two HELP',
    rules: ['alpha', 'full'],
    message: [],
    helper: ['alpha', 'full'],
    after: "for (const t of ['/beta:teach', '检查布线：只列问题，先不改。', '/fresh:hello']) await pressTool($, t)",
  },
  { send: 'three', rules: ['alpha', 'full'], message: ['teach', 'text', 'fresh'] },
  { send: '/beta:beta-mode fix it', rules: ['beta', 'limits'], message: [] },
  { send: 'five', rules: ['beta', 'limits'], message: [] },
  { send: '/alpha:alpha ultra' },
  { send: 'seven', rules: ['alpha', 'ultra'], message: [], after: "await choose($, '建模')" },
  { send: 'eight', rules: ['modeling'], message: [] },
  { send: '/alpha:alpha off' },
  { send: 'ten', rules: [], message: [] },
  { send: '用 建模，做把椅子', rules: [], message: ['modeling'] },
  { send: 'twelve', rules: ['modeling'], message: [] },
]
// Someone who just installed the bar: no workflow files, one plugin, one skill of their own.
const NEWCOMER = [
  // Left as it was: its start-up text and its line in the listing stay.
  { send: 'one', rules: [], message: ['opening', 'alpha listed'], after: "await pressTool($, '/study'); await sortFound($)" },
  { send: 'two', rules: [], message: ['own skill'], after: "await choose($, 'alpha')" },
  { send: 'three', rules: ['alpha'], message: [], after: "await pressTool($, '/alpha:alpha-review')" },
  { send: 'four', rules: ['alpha'], message: ['review'] },
]
// What the fake model answers when the bar asks it to sort.
const SORTED = {
  alpha: { kind: 'Code', about: '测试', rules: '/alpha:alpha', groups: [{ name: 'Check', tools: [{ run: '/alpha:alpha-review', nick: '检查', hint: '改完之后' }] }] },
  我的技能: { kind: 'Study', about: '测试', rules: '', groups: [{ name: 'Learn', tools: [{ run: '/study', nick: '学习', hint: '想学新东西时' }] }] },
}
const MARKS = {
  alpha: 'ALPHA-BODY',
  full: 'Current alpha level: full',
  ultra: 'Current alpha level: ultra',
  beta: 'BETA-BODY',
  limits: 'BETA-LIMITS',
  modeling: 'MODEL-RULES',
  teach: 'BETA-TEACH-BODY',
  text: '<tool name=\\"布线\\">\\n检查布线',
  fresh: 'Call the Skill tool with skill \\"fresh:hello\\"',
  'own skill': 'STUDY-BODY',
  review: 'ALPHA-REVIEW-BODY',
  // These must never show up once a file describes the plugin: it stays quiet until it is picked.
  opening: 'ALPHA-OPENING',
  'alpha listed': '- alpha:',
  'beta listed': '- beta:',
}
const marksIn = text => Object.keys(MARKS).filter(k => text.includes(MARKS[k]))

function prepare(dir, { steps, files, skill, from }) {
  fs.rmSync(dir, { recursive: true, force: true })
  fs.mkdirSync(path.join(dir, 'config/plugins'), { recursive: true })
  fs.mkdirSync(path.join(dir, 'work'))
  if (files) fs.cpSync(path.join(fixtures, 'quickbar'), path.join(dir, 'config/quickbar'), { recursive: true })
  if (skill) {
    fs.mkdirSync(path.join(dir, 'config/skills/study'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'config/skills/study/SKILL.md'), '---\nname: study\ndescription: Helps to learn\n---\n\nSTUDY-BODY\n')
  }
  const plugins = Object.fromEntries(['alpha', 'beta'].map(n => [`${n}@test`, [{ scope: 'user', installPath: path.join(fixtures, n) }]]))
  fs.writeFileSync(path.join(dir, 'config/plugins/installed_plugins.json'), JSON.stringify({ version: 2, plugins }))
  const bar = path.join(dir, 'bar')
  copyPlugin(bar, from)
  const file = path.join(bar, 'hooks/register.tsx')
  const head = 'export const register: Register = on => {\n'
  const source = fs.readFileSync(file, 'utf8')
  if (!source.includes(head)) throw new Error('register.tsx no longer starts as scripts/session.mjs expects')
  const clicks = steps.map((s, i) => (s.after ? `    if (turn === ${i + 1}) { ${s.after} }\n` : '')).join('')
  const stand = `  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    if (e.agentId) return r
    const turn = Number(await $.env.get('QUICKBAR_STEP_FILE').then(f => $.fs.read(String(f))))
${clicks}    return r
  })
`
  fs.writeFileSync(file, source.replace(head, () => head + stand))
  // As the README installs it: the folder is the marketplace.
  if (from) {
    const env = { ...process.env, CLAUDE_CONFIG_DIR: path.join(dir, 'config') }
    const installed = runEngine(['plugin', 'install', 'quickbar', '--marketplace', bar], env)
    if (!installed.ok) throw new Error(`install: ${installed.text}`)
  }
  return bar
}

function run(name, scenario) {
  const { steps, others } = scenario
  const dir = path.join(out, name)
  const bar = prepare(dir, scenario)
  const stepFile = path.join(dir, 'step.txt')
  const requests = []
  let step = 0
  let helped = false

  const server = http.createServer((req, res) => {
    let raw = ''
    req.on('data', d => (raw += d))
    req.on('end', () => {
      if (!req.url.includes('/messages') || req.url.includes('count_tokens')) {
        res.writeHead(200, { 'content-type': 'application/json' })
        return res.end('{"input_tokens":1}')
      }
      const body = JSON.parse(raw)
      const sorts = Object.keys(SORTED).find(o => raw.includes(`Sort the slash commands of \\"${o}\\"`))
      const rows = body.messages.map(m => JSON.stringify(m.content))
      const isHelper = !rows.some(r => r.includes('two HELP')) && rows.some(r => r.includes('HELPER-TASK'))
      const last = body.messages.findLastIndex(m => m.role === 'user')
      if (!sorts) requests.push({ step, isHelper, rules: marksIn(JSON.stringify(body.system ?? '')), message: marksIn(rows.slice(last).join()) })
      const isSpawn = steps[step - 1].send.endsWith('HELP') && !isHelper && !helped
      if (isSpawn) helped = true
      const input = { description: 'test', prompt: 'HELPER-TASK', subagent_type: 'general-purpose', run_in_background: false }
      const id = Math.random().toString(36).slice(2)
      if (!body.stream) {
        res.writeHead(200, { 'content-type': 'application/json' })
        const content = [{ type: 'text', text: sorts ? JSON.stringify(SORTED[sorts]) : 'ok' }]
        return res.end(JSON.stringify({ id: `msg_${id}`, type: 'message', role: 'assistant', model: body.model, content, stop_reason: 'end_turn', stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } }))
      }
      res.writeHead(200, { 'content-type': 'text/event-stream' })
      const ev = (type, data) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`)
      ev('message_start', { message: { id: `msg_${id}`, type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } })
      ev('content_block_start', { index: 0, content_block: isSpawn ? { type: 'tool_use', id: `toolu_${id}`, name: 'Agent', input: {} } : { type: 'text', text: '' } })
      ev('content_block_delta', { index: 0, delta: isSpawn ? { type: 'input_json_delta', partial_json: JSON.stringify(input) } : { type: 'text_delta', text: 'ok' } })
      ev('content_block_stop', { index: 0 })
      ev('message_delta', { delta: { stop_reason: isSpawn ? 'tool_use' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 1 } })
      ev('message_stop', {})
      res.end()
    })
  })

  return new Promise((resolve, reject) => {
    server.listen(0, '127.0.0.1', () => {
      const env = {
        ...process.env,
        CLAUDE_CONFIG_DIR: path.join(dir, 'config'),
        QUICKBAR_STEP_FILE: stepFile,
        ANTHROPIC_BASE_URL: `http://127.0.0.1:${server.address().port}`,
        ANTHROPIC_API_KEY: 'test-local-only',
      }
      delete env.CLAUDE_CODE_PLUGIN_DIRS
      const args = ['-p', '--model', 'haiku', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--no-session-persistence']
      args.push('--debug-file', path.join(dir, 'debug.txt'))
      for (const p of [...(scenario.from ? [] : [bar]), ...others.map(n => path.join(fixtures, n))]) args.push('--plugin-dir', p)
      const child = spawn(engine(), args, { cwd: path.join(dir, 'work'), env })
      const stop = setTimeout(() => child.kill(), 120_000)
      const send = () => {
        if (step === steps.length) return child.stdin.end()
        step++
        isAnswered = false
        fs.writeFileSync(stepFile, String(step))
        child.stdin.write(`${JSON.stringify({ type: 'user', message: { role: 'user', content: steps[step - 1].send } })}\n`)
      }
      // A command's own text goes out as a turn of its own a moment after the command ends, so wait for quiet.
      let quiet
      let isAnswered = false
      let buffer = ''
      child.stdout.on('data', d => {
        buffer += d
        const lines = buffer.split('\n')
        buffer = lines.pop()
        for (const line of lines) {
          if (line.includes('"type":"result"')) isAnswered = true
          if (!isAnswered) continue
          clearTimeout(quiet)
          quiet = setTimeout(send, 1500)
        }
      })
      child.stderr.on('data', d => process.stderr.write(d))
      child.on('error', reject)
      child.on('close', () => {
        clearTimeout(stop)
        server.close()
        resolve(judge(steps, requests, path.join(dir, 'debug.txt')).map(p => `${name}: ${p}`))
      })
      send()
    })
  })
}

function judge(steps, requests, debugFile) {
  const problems = []
  const same = (a, b) => [...a].sort().join() === [...b].sort().join()
  steps.forEach((s, i) => {
    const mine = requests.filter(r => r.step === i + 1)
    const main = mine.filter(r => !r.isHelper)
    const check = (what, want, got) => same(want, got) || problems.push(`step ${i + 1} "${s.send}": ${what} should be [${want}], was [${got}]`)
    if (s.rules === undefined) {
      if (main.length > 0) problems.push(`step ${i + 1} "${s.send}": the bar answers this one, no request expected`)
      return
    }
    if (main.length === 0) return problems.push(`step ${i + 1} "${s.send}": nothing was sent`)
    for (const r of main) check('rules', s.rules, r.rules)
    check('this message', s.message, main[0].message)
    if (s.helper) check('the helper', s.helper, mine.find(r => r.isHelper)?.message ?? ['no helper'])
  })
  const failed = fs.readFileSync(debugFile, 'utf8').split('\n').filter(l => l.includes('quickbar') && /hook failed|hook skipped|did not await|not loaded/.test(l))
  return [...problems, ...failed.slice(0, 5)]
}

export const daily = () => run('daily', { steps: DAILY, files: true, others: ['alpha', 'beta', 'fresh'] })

// `from` is this folder or an unpacked package. Either is installed the way the README says.
export async function newcomer(from = root) {
  const problems = await run('newcomer', { steps: NEWCOMER, skill: true, others: ['alpha'], from })
  const auto = path.join(out, 'newcomer/config/quickbar/auto')
  const written = fs.existsSync(auto) ? fs.readdirSync(auto).sort().join() : 'nothing'
  return [...problems, ...(written === 'alpha.json,我的技能.json' ? [] : [`newcomer: sorting wrote ${written}`])]
}
