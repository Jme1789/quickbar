import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import {
  byKind,
  foundFlows,
  hasRules,
  levelOf,
  namedFlow,
  ownerOf,
  parseFlow,
  rulesText,
  skillText,
  SORT_SCHEMA,
  sortedFile,
  sortPrompt,
  toolsOf,
  toolsText,
  withCommands,
  withoutPlugins,
} from './flows'
import type { Flow, Tool } from './flows'

const setAtom = atom({ plugin: 'quickbar', key: 'set' } as const, '')
const levelAtom = atom({ plugin: 'quickbar', key: 'level' } as const, '')
const openAtom = atom({ plugin: 'quickbar', key: 'open' } as const, '')
const viewAtom = atom({ plugin: 'quickbar', key: 'view' } as const, { flow: '', group: '' })
const pickedAtom = atom({ plugin: 'quickbar', key: 'picked' } as const, [])
const sortingAtom = atom({ plugin: 'quickbar', key: 'sorting' } as const, '')

// The system prompt section the rules are added to; every build has it.
const HOST = 'env_info_simple'
// Messages a person sent, not a notification, a schedule or another session.
const PERSON = ['composer', 'bridge', 'sdk']

// Windows sets USERPROFILE, not HOME.
const claudeDir = async ($: EngineInterface) =>
  (await $.env.get('CLAUDE_CONFIG_DIR')) ?? `${(await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))}/.claude`

async function readFlows($: EngineInterface, dir: string): Promise<Flow[]> {
  const files = (await $.fs.list(dir).catch(() => [])).map(f => f.name).filter(n => n.endsWith('.json'))
  const flows: Flow[] = []
  for (const file of files.sort()) {
    try {
      flows.push(parseFlow(await $.fs.read(`${dir}/${file}`)))
    } catch (err) {
      $.ui.toast(`工作流清单 ${file} 读不了：${String(err)}`)
    }
  }
  return flows
}

// Three layers: what is installed, how the model sorted it, and what the person wrote, which wins.
async function load($: EngineInterface): Promise<Flow[]> {
  const dir = `${await claudeDir($)}/quickbar`
  const own = await readFlows($, dir)
  const commands = await $.command.list().catch(() => [])
  return byKind([...own, ...foundFlows(commands, own, await readFlows($, `${dir}/auto`))].map(f => withCommands(f, commands)))
}

// Read once, and again each time a person opens a list, so a new file or plugin shows up then.
let loaded: Promise<Flow[]> | undefined
const reload = ($: EngineInterface) => {
  loaded = load($).then(flows => {
    if (flows.length === 0) loaded = undefined
    return flows
  })
  return loaded
}
const getFlows = ($: EngineInterface) => loaded ?? reload($)
const current = async ($: EngineInterface) => {
  const set = await read($, setAtom)
  return (await getFlows($)).find(f => f.name === set)
}

// Where a plugin was installed, so it may itself stay off. The person's own skills, with no plugin, are in the settings folder.
async function rootOf($: EngineInterface, plugin: string) {
  if (plugin === '') return claudeDir($)
  const { plugins } = JSON.parse(await $.fs.read(`${await claudeDir($)}/plugins/installed_plugins.json`)) as {
    plugins: Record<string, { installPath: string }[]>
  }
  const root = Object.entries(plugins).find(([id]) => id.startsWith(`${plugin}@`))?.[1][0]?.installPath.replaceAll('\\', '/')
  if (root === undefined) throw new Error(`${plugin} 还没安装`)
  return root
}

async function readSkill($: EngineInterface, plugin: string, name: string) {
  const root = await rootOf($, plugin)
  const dir = `${root}/skills/${name}`
  return $.fs.read(`${dir}/SKILL.md`).then(
    text => skillText(dir, text),
    async () => skillText(`${root}/commands`, await $.fs.read(`${root}/commands/${name}.md`)),
  )
}

const rules = async ($: EngineInterface, f: Flow, level: string) =>
  rulesText(f, f.rulesSkill === undefined ? '' : await readSkill($, f.plugin ?? '', f.rulesSkill), level)

async function toolText($: EngineInterface, flow: Flow, tool: Tool) {
  if (!tool.run.startsWith('/')) return { tool, text: tool.run }
  const parts = tool.run.slice(1).split(':')
  const plugin = parts.length > 1 ? (parts.shift() ?? '') : (flow.plugin ?? '')
  // The app's own plugins are not in the list of installed ones; the model can still call theirs.
  const text = await readSkill($, plugin, parts.join('/')).catch(() => `Call the Skill tool with skill "${tool.run.slice(1)}" first, and follow it.`)
  return { tool, text }
}

// Kept with the conversation, so a restart of the app does not drop it; a new conversation starts with none.
async function choose($: EngineInterface, set: string, level = '') {
  await update($, setAtom, () => set, { lasts: 'transcript' })
  await update($, levelAtom, () => level, { lasts: 'transcript' })
  $.ui.invalidate('prompt.section')
}

// A command may not send a message itself, so what was typed after it goes out once the command has ended.
const sendAfter = ($: EngineInterface, text: string) => $.clock.after(0, () => void $.prompt.submit({ text, asUser: true }))

// One model call for each plugin not sorted yet, and only when the person asks for it. The result is a file like the ones they write.
async function sortFound($: EngineInterface) {
  const commands = await $.command.list()
  const todo = (await reload($)).filter(f => f.isFound && !f.isSorted)
  const failed: string[] = []
  let done = 0
  await update($, sortingAtom, () => `0/${todo.length}`)
  const sortOne = async ({ name }: Flow) => {
    const own = commands.filter(c => ownerOf(c) === name)
    try {
      const r = await $.model.complete({ model: 'sonnet', prompt: sortPrompt(name, own), schema: SORT_SCHEMA, maxTokens: 8000, timeoutMs: 180_000 })
      if (!r.isAnswered) throw new Error(`模型没有回答，${r.reason}`)
      await $.fs.write(`${await claudeDir($)}/quickbar/auto/${name}.json`, sortedFile(name, own, r.text))
    } catch (err) {
      failed.push(`${name}（${String(err)}）`)
    }
    done++
    await update($, sortingAtom, () => `${done}/${todo.length}`)
  }
  for (let i = 0; i < todo.length; i += 3) await Promise.all(todo.slice(i, i + 3).map(sortOne))
  await reload($)
  await update($, sortingAtom, () => '')
  $.ui.toast(failed.length === 0 ? `整理好了 ${done} 个` : `没整理成：${failed.join('、')}`)
}

const pressOpen = ($: EngineInterface, what: string) => update($, openAtom, o => (o === what ? '' : what))
const pressTool = ($: EngineInterface, run: string) =>
  update($, pickedAtom, p => (p.includes(run) ? p.filter(r => r !== run) : [...p, run]))

// Columns are counted in cells: a Chinese character takes two.
const cells = (text: string) => [...text].reduce((n, c) => n + (c > '\u2e80' ? 2 : 1), 0)
const widest = (texts: string[]) => Math.max(0, ...texts.map(cells))

// How many lines high a wrapping row of these buttons is, with the line drawn under it. Counted a little high.
function headHeight(labels: string[], columns: number) {
  let lines = 1
  let used = 0
  for (const label of labels) {
    const width = cells(label) + 3
    if (used > 0 && used + width > columns) {
      lines++
      used = 0
    }
    used += width
  }
  return lines * 1.7 + 0.4
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const r = await next(e)
    await update($, sortingAtom, () => '')
    await reload($)
    return r
  }).catch(($, e, next) => next(e))

  // The chosen workflow's rules. A changed answer replaces the old text whole, so nothing of another one stays behind.
  on('prompt.section', { name: HOST }, async ($, e, next) => {
    const r = await next(e)
    const flow = await current($)
    const level = await read($, levelAtom)
    const text =
      flow !== undefined &&
      hasRules(flow) &&
      (await rules($, flow, level).catch(async (err: unknown) => {
        // The bar must not show a workflow whose rules were not sent.
        await choose($, '')
        $.ui.toast(`${flow.name} 没生效，规则读不出来：${String(err)}`)
        return false as const
      }))
    return { text: text ? `${r.text ?? ''}\n\n${text}` : r.text, breakPromptCache: true }
  })

  // Plugins a file describes stay quiet until picked: their start-up text and their lines in the listings are left out.
  on('prompt.attachment', async ($, e, next) => {
    const r = await next(e)
    if (r.text === null) return r
    const text = r.text
    const flows = (await getFlows($)).filter(f => !f.isFound)
    if (e.type === 'skill_listing' || e.type === 'agent_listing_delta') {
      return { text: withoutPlugins(text, flows.flatMap(f => f.plugin ?? [])) }
    }
    return e.origin.kind === 'hook' && flows.some(f => f.mute !== undefined && text.includes(f.mute)) ? { text: null } : r
  })

  // The rules reach helpers too where the file says so. A fork or a resumed helper has them already.
  on('agent.spawn', async ($, e, next) => {
    const flow = await current($)
    if (e.fork || e.resume || !flow?.helpers) return next(e)
    return next({ ...e, prompt: `${await rules($, flow, await read($, levelAtom))}\n\n# Your task\n\n${e.prompt}` })
  }).catch(($, e, next) => next(e))

  on('prompt.submit', async ($, e, next) => {
    if (e.isMeta || e.command || !PERSON.includes(e.origin.kind)) return next(e)
    const context = [...(e.context ?? [])]
    const flows = await getFlows($)

    // The section goes out one message later than a workflow named in the text, so this message carries the rules itself.
    const named = namedFlow(e.text, flows)
    if (named !== undefined && named.name !== (await read($, setAtom))) {
      await rules($, named, '').then(
        async text => {
          context.push(text)
          await choose($, named.name, named.level)
        },
        (err: unknown) => $.ui.toast(`${named.name} 没生效，规则读不出来：${String(err)}`),
      )
    }

    const picked = await read($, pickedAtom)
    if (picked.length > 0) {
      const tools = flows.flatMap(f => toolsOf(f).map(tool => ({ f, tool })))
      const chosen = picked.flatMap(run => tools.find(t => t.tool.run === run) ?? [])
      if (chosen.length > 0) context.push(toolsText(await Promise.all(chosen.map(t => toolText($, t.f, t.tool)))))
      await update($, pickedAtom, () => [])
      await update($, openAtom, () => '')
    }
    return next(context.length > 0 ? { ...e, context } : e)
  })

  // A typed rules command turns the same switch as a click, so two workflows' rules are never in force together.
  on('command.run', async ($, e, next) => {
    const flow = (await getFlows($)).find(
      f => f.rulesSkill !== undefined && (e.command === f.rulesSkill || e.command === `${f.plugin}:${f.rulesSkill}`),
    )
    if (flow === undefined) return next(e)
    const args = e.args.trim()
    if (flow.levels.length === 0) {
      await choose($, flow.name)
      if (args !== '') sendAfter($, args)
      return { text: args === '' ? `${flow.name}，下一条消息起生效` : `${flow.name} 已生效` }
    }
    const arg = args.toLowerCase()
    if (arg === 'off') {
      await choose($, '')
      return { text: `${flow.name} 已关，下一条消息起生效` }
    }
    // Any other argument is the plugin's own.
    if (arg !== '' && !flow.levels.includes(arg)) return next(e)
    const level = arg !== '' ? arg : (await read($, setAtom)) === flow.name ? levelOf(flow, await read($, levelAtom)) : flow.level
    await choose($, flow.name, level)
    return { text: `${flow.name} ${level}，下一条消息起生效` }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    // Other mods share this slot: theirs draw below ours. next(e) rejects only when nothing answers beneath (tests).
    const below = await next(e).catch(() => undefined)

    const flows = await getFlows($)
    const set = await read($, setAtom)
    const flow = flows.find(f => f.name === set)
    const level = flow && levelOf(flow, await read($, levelAtom))
    const open = await read($, openAtom)
    const view = await read($, viewAtom)
    const picked = await read($, pickedAtom)
    const sorting = await read($, sortingAtom)

    const { Box, Text, Button } = $.ui.resolve(e)
    const isTerminal = e.surface === 'terminal'
    const isDesktop = e.surface === 'desktop'
    // As tall as a raised button, so a row keeps its height when one lights up.
    const rowHeight = isTerminal ? 1 : 1.4
    const rowGap = isTerminal ? 0 : 0.6

    const line = () =>
      isDesktop ? (
        <Box height={0.05} flexShrink={0} backgroundColor="promptBorder" />
      ) : isTerminal ? (
        <Text dimColor wrap="truncate-end">
          {'─'.repeat(e.props.bodyColumns)}
        </Text>
      ) : null
    const tick = () => (isDesktop ? <Box width={0.12} height={0.7} flexShrink={0} backgroundColor="promptBorder" /> : <Text dimColor>│</Text>)

    // White is in force, raised is open, plain is neither.
    const levelButtons = (f: Flow, site: string) =>
      (f.levels.length > 0 ? f.levels : hasRules(f) ? ['on'] : []).map(l => {
        const isOn = f.name === set && (f.levels.length === 0 || l === level)
        return (
          <Button
            key={`${site}-${f.name}-${l}`}
            label={l}
            {...(isOn ? { variant: 'primary' as const } : { plain: true as const, dimColor: true })}
            onPress={() => (isOn ? choose($, '') : choose($, f.name, l))}
          />
        )
      })
    const opener = (key: string, label: string, isOpen: boolean, onPress: () => Promise<unknown>) => (
      <Button key={key} label={label} {...(isOpen ? {} : { plain: true as const })} onPress={onPress} />
    )

    // A column that shares what the fixed ones leave. It starts at width 0: a card never gets narrower than its content asks.
    const fluid = (text: string, share = 1, isDim = true) => (
      <Box width={0} flexGrow={share}>
        <Text dimColor={isDim} wrap="truncate-end">
          {text}
        </Text>
      </Box>
    )

    // A row cuts long text short; resting on it shows all of it in a card the desktop floats. Elsewhere a card would cover the rows.
    // The app puts a card right above its box, and resting on the card counts as resting on the box. So a row's box is a line with no
    // width, as tall as the whole panel: every card opens above the panel, and the pointer can go from row to row.
    const withCard = (key: string, index: number, columns: number, head: number, row: JSX.Element, texts: string[]) => {
      if (!isDesktop) return row
      const top = e.props.scroll.offset - head
      return (
        <Box key={key} position="absolute" top={top} bottom={0} left={0} width={0}>
          <Box position="absolute" top={index - top} left={0} width={columns} height={1} flexDirection="column">
            {row}
          </Box>
          <Box position="absolute" display="none" hover={{ display: 'flex' }} flexDirection="column" rowGap={1}>
            {texts
              .filter(t => t !== '')
              .map((t, i) => (
                <Text dimColor={i > 0}>{t}</Text>
              ))}
          </Box>
        </Box>
      )
    }

    // `columns` is the width of the list, `head` the height of what the panel has above it.
    const toolRows = (tools: Tool[], columns: number, head: number) => {
      const nicks = widest(tools.map(t => t.nick))
      const runs = tools.map(t => (t.run.startsWith('/') ? t.run : '一段话'))
      return (
        <Box flexDirection="column" height={isDesktop ? tools.length : undefined} flexShrink={0}>
          {tools.map((t, i) => {
            const isPicked = picked.includes(t.run)
            return withCard(
              `card-${t.run}`,
              i,
              columns,
              head,
              <Button
                key={`tool-${t.run}`}
                plain
                label={`${isPicked ? '已附上 ' : ''}${t.nick} ${runs[i]} ${t.hint}`}
                onPress={() => pressTool($, t.run)}
              >
                <Box flexDirection="row" columnGap={1} paddingX="xs">
                  <Box width={1} flexShrink={0}>
                    <Text color={isPicked ? 'success' : 'inactive'}>+</Text>
                  </Box>
                  {nicks > 0 && (
                    <Box width={nicks + 1} flexShrink={0}>
                      <Text weight="semibold">{t.nick}</Text>
                    </Box>
                  )}
                  {fluid(runs[i] ?? '', widest(runs) + 1, false)}
                  {fluid(t.hint, 28)}
                </Box>
              </Button>,
              [`${t.nick} ${t.run}`.trim(), t.hint, t.full ?? ''],
            )
          })}
        </Box>
      )
    }

    const pickedTools = picked.flatMap(run => flows.flatMap(toolsOf).find(t => t.run === run) ?? [])
    const pickedLabel = (t: Tool) => `${[t.nick, t.run.startsWith('/') ? t.run : ''].filter(s => s !== '').join(' ')} ×`
    const pickedHead = picked.length > 0 ? headHeight(['附在下一条', ...pickedTools.map(pickedLabel)], e.props.bodyColumns) : 0
    const pickedRow = () => (
      <Box flexDirection="row" alignItems="center" columnGap={1} rowGap={rowGap} flexWrap="wrap" paddingLeft="xs">
        <Text dimColor>附在下一条</Text>
        {pickedTools.map(t => (
          <Button key={`picked-${t.run}`} plain label={pickedLabel(t)} onPress={() => pressTool($, t.run)} />
        ))}
      </Box>
    )

    const flowList = () => {
      const kinds = widest(flows.map(f => f.kind)) + 2
      const names = widest(flows.map(f => f.name)) + 2
      const row = (name: string, kind: string, about: string) => (
        <Button
          key={`flow-${name}`}
          plain
          label={`${name || 'off'} ${about}`}
          onPress={async () => {
            await choose($, name, flows.find(f => f.name === name)?.level)
            await update($, openAtom, () => '')
          }}
        >
          <Box flexDirection="row" columnGap={1} paddingX="xs">
            <Box width={kinds} flexShrink={0}>
              <Text dimColor>{kind}</Text>
            </Box>
            <Box width={names} flexShrink={0}>
              <Text weight={name === (flow?.name ?? '') ? 'semibold' : undefined}>{name || 'off'}</Text>
            </Box>
            {fluid(about)}
          </Box>
        </Button>
      )
      return (
        <Box flexDirection="column">
          {flows.map((f, i) => row(f.name, flows[i - 1]?.kind === f.kind ? '' : f.kind, f.about))}
          {row('', '', '不加载任何规则')}
        </Box>
      )
    }

    const allTools = () => {
      const shown = flows.find(f => f.name === view.flow) ?? flow ?? flows[0]
      if (shown === undefined) return <Text dimColor>还没有工作流，也没有找到插件</Text>
      const groups = shown.more.length > 0 ? { ...shown.groups, More: [...(shown.groups.More ?? []), ...shown.more] } : shown.groups
      const group = groups[view.group] ? view.group : (Object.keys(groups)[0] ?? '')
      const isUnsorted = flows.some(f => f.isFound && !f.isSorted)
      const names = Math.max(widest(flows.map(f => f.name)), isUnsorted ? cells('自动整理') + 1 : 0) + 2
      const columns = e.props.bodyColumns - names - 1
      return (
        <Box flexDirection="row" columnGap={1}>
          <Box flexDirection="column" width={names} flexShrink={0}>
            {flows.map((f, i) => (
              <Box key={`row-${f.name}`} flexDirection="column">
                {flows[i - 1]?.kind !== f.kind && (
                  <Box paddingX="xs">
                    <Text dimColor>{f.kind}</Text>
                  </Box>
                )}
                <Box flexDirection="row" alignItems="center" minHeight={rowHeight}>
                  {opener(`view-${f.name}`, f.name, f === shown, () => update($, viewAtom, () => ({ flow: f.name, group: '' })))}
                </Box>
              </Box>
            ))}
            {isUnsorted && (
              <Box flexDirection="row" alignItems="center" minHeight={rowHeight}>
                <Button
                  key="sort"
                  plain
                  dimColor
                  label={sorting === '' ? '自动整理' : `整理中 ${sorting}`}
                  onPress={() => void (sorting === '' && $.clock.after(0, () => void sortFound($)))}
                />
              </Box>
            )}
          </Box>
          <Box flexDirection="column" flexGrow={1} flexShrink={1} minWidth={0} rowGap={rowGap}>
            <Box flexDirection="row" alignItems="center" columnGap={1} rowGap={rowGap} flexWrap="wrap" minHeight={rowHeight}>
              {levelButtons(shown, 'all')}
              {hasRules(shown) && tick()}
              {Object.keys(groups).map(g =>
                opener(`group-${g}`, g, g === group, () => update($, viewAtom, () => ({ flow: shown.name, group: g }))),
              )}
            </Box>
            {isDesktop && line()}
            {toolRows(groups[group] ?? [], columns, pickedHead + headHeight([...shown.levels, 'on', ...Object.keys(groups)], columns))}
          </Box>
        </Box>
      )
    }

    const openTools = open.startsWith('tools:') ? flow?.groups[open.slice('tools:'.length)] : undefined
    const opened = open === 'list' ? flowList() : open === 'all' ? allTools() : openTools && toolRows(openTools, e.props.bodyColumns, pickedHead)

    // The band sits on the prompt and grows upward: what opens goes on top, so the row never moves under the pointer.
    const mine = (
      <Box flexDirection="column" width={isTerminal ? e.props.bodyColumns : undefined} rowGap={rowGap}>
        {picked.length > 0 && pickedRow()}
        {picked.length > 0 && line()}
        {opened}
        {opened && line()}
        <Box flexDirection="row" alignItems="center" columnGap={1} rowGap={rowGap} flexWrap="wrap" minHeight={rowHeight}>
          {opener('flow', `${flow?.name ?? 'off'} ${open === 'list' ? '▴' : '▾'}`, open === 'list', async () => {
            await reload($)
            await pressOpen($, 'list')
          })}
          {flow && levelButtons(flow, 'level')}
          <Box flexGrow={1} flexDirection="row" alignItems="center" justifyContent="flex-end" columnGap={1} rowGap={rowGap} flexWrap="wrap">
            {flow && Object.keys(flow.groups).map(g => opener(`tools-${g}`, g, open === `tools:${g}`, () => pressOpen($, `tools:${g}`)))}
            {flow && tick()}
            {opener('all', 'All', open === 'all', async () => {
              await reload($)
              if (flow) await update($, viewAtom, v => (v.flow === flow.name ? v : { flow: flow.name, group: '' }))
              await pressOpen($, 'all')
            })}
          </Box>
        </Box>
      </Box>
    )
    // What is below may not sit under a Box with a width.
    return below ? (
      <Box flexDirection="column">
        {mine}
        {below}
      </Box>
    ) : (
      mine
    )
  }).catch(($, e, next) => next(e))
}
