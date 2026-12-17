import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
  type McpUiHostContext,
} from '@modelcontextprotocol/ext-apps'

type PanelTool = {
  nick: string
  run: string
  hint: string
  full?: string
  available: boolean
}

type PanelFlow = {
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

type CatalogSnapshot = {
  flows: PanelFlow[]
  unsorted: { name: string; commandCount: number }[]
  configDir: string
  errors: string[]
}

type ContextBlock = {
  label: string
  text: string
}

type PrepareContextResult = {
  blocks: ContextBlock[]
  errors: string[]
}

type SortTask = {
  owner: string
  prompt: string
}

type ToolContext = {
  key: string
  flowName: string
  groupName: string
  tool: PanelTool
}

type UiState = {
  snapshot: CatalogSnapshot | null
  activeFlow: string
  activeLevel: string
  rulePending: boolean
  viewFlow: string
  viewGroup: string
  picked: string[]
  pendingExpanded: boolean
  status: string
  statusTone: 'normal' | 'ok' | 'error'
  refreshing: boolean
  sorting: boolean
  connected: boolean
  canUpdateContext: boolean
  canSendMessage: boolean
}

const MORE_GROUP = '__more__'

const state: UiState = {
  snapshot: null,
  activeFlow: '',
  activeLevel: '',
  rulePending: false,
  viewFlow: '',
  viewGroup: '',
  picked: [],
  pendingExpanded: false,
  status: '正在连接…',
  statusTone: 'normal',
  refreshing: false,
  sorting: false,
  connected: false,
  canUpdateContext: false,
  canSendMessage: false,
}

const app = new App({ name: 'QuickBar', version: '0.4.5' }, {})

const topRuleWrap = document.getElementById('top-rule-wrap') as HTMLDivElement
const refreshBtn = document.getElementById('refresh-btn') as HTMLButtonElement
const noticeBar = document.getElementById('notice-bar') as HTMLElement
const pendingBar = document.getElementById('pending-bar') as HTMLElement
const railList = document.getElementById('rail-list') as HTMLDivElement
const railFoot = document.getElementById('rail-foot') as HTMLDivElement
const sortBtn = document.getElementById('sort-btn') as HTMLButtonElement
const mainHead = document.getElementById('main-head') as HTMLDivElement
const toolList = document.getElementById('tool-list') as HTMLElement
const hovercard = document.getElementById('hovercard') as HTMLDivElement
const statusText = document.getElementById('status-text') as HTMLSpanElement

let syncSeq = 0
let hoveredCtx: ToolContext | null = null
let hoveredRowEl: HTMLElement | null = null
let hideRaf: number | null = null

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  if (className) node.className = className
  if (text !== undefined) node.textContent = text
  return node
}

function isCatalogSnapshot(value: unknown): value is CatalogSnapshot {
  if (typeof value !== 'object' || value === null) return false
  const v = value as Record<string, unknown>
  return Array.isArray(v.flows) && Array.isArray(v.unsorted) && typeof v.configDir === 'string'
}

function applyTheme(ctx?: McpUiHostContext): void {
  if (!ctx) return
  if (ctx.theme) applyDocumentTheme(ctx.theme)
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables)
}

function setStatus(text: string, tone: UiState['statusTone'] = 'normal'): void {
  state.status = text
  state.statusTone = tone
  renderFooter()
}

function allToolsOf(flow: PanelFlow): PanelTool[] {
  return [...Object.values(flow.groups).flat(), ...flow.more]
}

function groupKeysOf(flow: PanelFlow): string[] {
  const keys = Object.keys(flow.groups)
  if (flow.more.length > 0) keys.push(MORE_GROUP)
  return keys
}

function toolsInGroup(flow: PanelFlow, groupKey: string): PanelTool[] {
  if (groupKey === MORE_GROUP) return flow.more
  return flow.groups[groupKey] ?? []
}

function groupDisplayName(groupKey: string): string {
  return groupKey === MORE_GROUP ? 'More' : groupKey
}

function toolKey(flowName: string, groupKey: string, run: string): string {
  return `${flowName}::${groupKey}::${run}`
}

function findFlow(name: string): PanelFlow | undefined {
  return state.snapshot?.flows.find(f => f.name === name)
}

function findToolByRun(run: string): { flow: PanelFlow; tool: PanelTool } | undefined {
  if (!state.snapshot) return undefined
  for (const flow of state.snapshot.flows) {
    const hit = allToolsOf(flow).find(t => t.run === run)
    if (hit) return { flow, tool: hit }
  }
  return undefined
}

function appendZeroDupTitle(container: HTMLElement, tool: PanelTool): void {
  const nick = tool.nick.trim()
  const run = tool.run.trim()
  const isSlash = run.startsWith('/')

  if (isSlash) {
    if (!nick || nick === run || `/${nick}` === run) {
      container.appendChild(el('span', 't-title mono', run))
    } else {
      container.appendChild(el('span', 't-title', nick))
      container.appendChild(el('span', 't-cmd', run))
    }
  } else {
    container.appendChild(el('span', 't-title', nick || '一段话'))
    container.appendChild(el('span', 't-tag', '一段话'))
  }
}

function appendDescriptionBody(container: HTMLElement, tool: PanelTool): void {
  const hint = tool.hint.trim()
  const full = (tool.full ?? '').trim()
  const isSlash = tool.run.startsWith('/')

  if (hint) container.appendChild(el('div', 'desc-lead', hint))
  if (full && full !== hint) container.appendChild(el('div', 'desc-full', full))
  if (!isSlash) container.appendChild(el('pre', 'desc-pre', tool.run))
  if (!hint && !full && isSlash) container.appendChild(el('div', 'desc-full', '暂无附加说明'))
}

function formatToolChipLabel(run: string): string {
  const hit = findToolByRun(run)
  if (!hit) return run
  const nick = hit.tool.nick.trim()
  if (run.startsWith('/')) {
    return nick && nick !== run ? `${nick} ${run}` : run
  }
  return nick || '一段话'
}

function formatRuleChipLabel(): string {
  if (state.activeFlow === 'off') return '规则: 关闭'
  if (!state.activeFlow) return ''
  return state.activeLevel ? `规则: ${state.activeFlow} ${state.activeLevel}` : `规则: ${state.activeFlow}`
}

function ensureValidView(): void {
  const flows = state.snapshot?.flows ?? []
  if (flows.length === 0) {
    state.viewFlow = ''
    state.viewGroup = ''
    return
  }
  if (!flows.some(f => f.name === state.viewFlow)) {
    const preferred =
      state.activeFlow && state.activeFlow !== 'off' && flows.some(f => f.name === state.activeFlow)
        ? state.activeFlow
        : flows[0].name
    state.viewFlow = preferred
  }
  const flow = findFlow(state.viewFlow)
  if (!flow) {
    state.viewGroup = ''
    return
  }
  const keys = groupKeysOf(flow)
  if (!keys.includes(state.viewGroup)) {
    state.viewGroup = keys[0] ?? ''
  }
}

function applySnapshot(snap: CatalogSnapshot, sourceStatus?: string): void {
  state.snapshot = snap
  let contextChanged = false

  if (state.activeFlow && state.activeFlow !== 'off') {
    const active = snap.flows.find(f => f.name === state.activeFlow)
    if (!active || !active.hasRules) {
      state.activeFlow = ''
      state.activeLevel = ''
      if (state.rulePending) {
        state.rulePending = false
        contextChanged = true
      }
    } else if (active.levels.length > 0 && !active.levels.includes(state.activeLevel)) {
      state.activeLevel = active.level || active.levels[0]
      if (state.rulePending) contextChanged = true
    } else if (active.levels.length === 0 && state.activeLevel !== '') {
      state.activeLevel = ''
      if (state.rulePending) contextChanged = true
    }
  }

  const allRuns = new Set(snap.flows.flatMap(f => allToolsOf(f).map(t => t.run)))
  const nextPicked = state.picked.filter(run => allRuns.has(run))
  if (nextPicked.length !== state.picked.length) {
    state.picked = nextPicked
    contextChanged = true
  }

  ensureValidView()
  hideHovercard()

  if (sourceStatus) {
    state.status = sourceStatus
    state.statusTone = snap.errors.length > 0 ? 'error' : 'normal'
  }

  render()
  if (contextChanged) void syncModelContext()
}

async function syncModelContext(): Promise<void> {
  const seq = ++syncSeq
  if (!state.connected) return

  if (!state.canUpdateContext) {
    if (state.rulePending || state.picked.length > 0) {
      setStatus('当前视图无对话上下文，请在对话侧边栏打开 QuickBar', 'error')
    }
    return
  }

  const hasPending = state.rulePending || state.picked.length > 0
  if (!hasPending) {
    try {
      await app.updateModelContext({ content: [] })
      if (seq !== syncSeq) return
      setStatus('已清空下一条消息附件', 'normal')
    } catch (err) {
      if (seq !== syncSeq) return
      setStatus(`清空上下文失败：${String(err)}`, 'error')
    }
    return
  }

  try {
    const toolRes = await app.callServerTool({
      name: 'quickbar_prepare_context',
      arguments: {
        flow: state.rulePending ? state.activeFlow : '',
        level: state.rulePending ? state.activeLevel : '',
        picked: state.picked,
      },
    })
    if (seq !== syncSeq) return
    if (toolRes.isError) {
      setStatus('准备上下文失败', 'error')
      return
    }

    const structured = (toolRes.structuredContent ?? {}) as Partial<PrepareContextResult>
    const blocks = Array.isArray(structured.blocks) ? structured.blocks : []
    const errors = Array.isArray(structured.errors) ? structured.errors : []

    await app.updateModelContext({
      content: blocks.map(b => ({
        type: 'text' as const,
        text: b.text,
        _meta: { 'com.google.antigravity/ui': { label: b.label } },
      })),
    })
    if (seq !== syncSeq) return

    if (errors.length > 0) {
      setStatus(errors.join('；'), 'error')
    } else {
      setStatus(`已附 ${blocks.length} 项到下一条消息`, 'ok')
    }
  } catch (err) {
    if (seq !== syncSeq) return
    setStatus(`同步上下文失败：${String(err)}`, 'error')
  }
}

async function refreshCatalog(userInitiated: boolean): Promise<void> {
  if (state.refreshing || !state.connected) return
  state.refreshing = true
  refreshBtn.disabled = true
  if (userInitiated) setStatus('正在刷新清单…', 'normal')

  try {
    const res = await app.callServerTool({ name: 'quickbar_catalog', arguments: {} })
    if (res.isError) {
      setStatus('刷新失败', 'error')
      return
    }
    if (isCatalogSnapshot(res.structuredContent)) {
      const snap = res.structuredContent
      const msg = userInitiated ? `已刷新，共 ${snap.flows.length} 个工作流` : `已加载 ${snap.flows.length} 个工作流`
      applySnapshot(snap, msg)
    } else {
      setStatus('清单数据格式异常', 'error')
    }
  } catch (err) {
    setStatus(`刷新失败：${String(err)}`, 'error')
  } finally {
    state.refreshing = false
    refreshBtn.disabled = false
  }
}

async function triggerAutoSort(): Promise<void> {
  if (state.sorting || !state.snapshot || state.snapshot.unsorted.length === 0) return
  const caps = app.getHostCapabilities()
  if (!caps?.message) {
    setStatus('当前视图不支持后台整理，请在对话侧边栏打开', 'error')
    return
  }

  state.sorting = true
  renderRail()
  setStatus('正在生成自动整理任务…', 'normal')

  try {
    const promptRes = await app.callServerTool({ name: 'quickbar_sort_prompt', arguments: {} })
    if (promptRes.isError) {
      setStatus('生成整理任务失败', 'error')
      return
    }

    const tasks = ((promptRes.structuredContent as { tasks?: SortTask[] } | undefined)?.tasks ?? []).filter(
      t => typeof t.owner === 'string' && typeof t.prompt === 'string',
    )

    if (tasks.length === 0) {
      setStatus('没有需要整理的插件', 'normal')
      await refreshCatalog(false)
      return
    }

    const sections = tasks.map((task, idx) =>
      [
        `## 插件 ${idx + 1}: ${task.owner}`,
        task.prompt,
        `完成后请调用 MCP 工具 \`quickbar_save_auto\`，参数为 \`owner: "${task.owner}"\` 以及 \`answerJson\`（上面要求格式的纯 JSON 字符串）。`,
      ].join('\n\n'),
    )

    const fullPrompt = [
      `请在后台自动整理以下 ${tasks.length} 个未整理的 QuickBar 插件清单。`,
      '对每个插件按要求生成合法 JSON，并逐一调用 MCP 工具 `quickbar_save_auto` 保存。不要修改任何项目源码，全部保存完成后简要汇报即可。',
      ...sections,
    ].join('\n\n')

    const msgRes = await app.sendMessage({
      role: 'user',
      content: [{ type: 'text', text: fullPrompt }],
      _meta: { 'com.google.antigravity/message': { target: 'new' } },
    } as Parameters<App['sendMessage']>[0])

    if (msgRes?.isError) {
      setStatus('后台整理请求未获批准', 'error')
    } else {
      setStatus(`已启动后台整理（${tasks.length} 个），完成后点刷新`, 'ok')
    }
  } catch (err) {
    setStatus(`自动整理失败：${String(err)}`, 'error')
  } finally {
    state.sorting = false
    renderRail()
  }
}

function toggleRuleLevel(flow: PanelFlow, level: string): void {
  const isSameOn = state.rulePending && state.activeFlow === flow.name && (flow.levels.length === 0 || state.activeLevel === level)
  if (isSameOn) {
    state.activeFlow = 'off'
    state.activeLevel = ''
    state.rulePending = true
  } else {
    state.activeFlow = flow.name
    state.activeLevel = flow.levels.length > 0 ? level : ''
    state.rulePending = true
  }
  render()
  void syncModelContext()
}

function clearPendingRule(): void {
  state.activeFlow = ''
  state.activeLevel = ''
  state.rulePending = false
  render()
  void syncModelContext()
}

function toggleToolPick(run: string): void {
  if (state.picked.includes(run)) {
    state.picked = state.picked.filter(r => r !== run)
  } else {
    state.picked = [...state.picked, run]
  }
  if (state.picked.length <= 4) state.pendingExpanded = false
  render()
  void syncModelContext()
}

function clearAllPending(): void {
  state.activeFlow = ''
  state.activeLevel = ''
  state.rulePending = false
  state.picked = []
  state.pendingExpanded = false
  render()
  void syncModelContext()
}

// =====================================================================
// Nearby Non-Blocking Hovercard (6px above hovered row, pointer-events: none)
// Always right next to the user's eye, leaves rows below uncovered, NEVER snags!
// =====================================================================

function cancelHoverHide(): void {
  if (hideRaf !== null) {
    window.cancelAnimationFrame(hideRaf)
    hideRaf = null
  }
}

function hideHovercard(): void {
  cancelHoverHide()
  hoveredCtx = null
  hoveredRowEl = null
  hovercard.classList.remove('visible')
  hovercard.hidden = true
  hovercard.setAttribute('aria-hidden', 'true')
}

function scheduleHoverHide(leavingKey: string): void {
  cancelHoverHide()
  hideRaf = window.requestAnimationFrame(() => {
    hideRaf = null
    if (hoveredCtx?.key === leavingKey) hideHovercard()
  })
}

function renderHovercardContent(ctx: ToolContext): void {
  hovercard.replaceChildren()
  const head = el('div', 'hc-head')
  const titleLine = el('div', 'tool-head-line')
  appendZeroDupTitle(titleLine, ctx.tool)
  if (!ctx.tool.available) titleLine.appendChild(el('span', 't-tag danger', '未安装'))
  head.appendChild(titleLine)
  head.appendChild(el('div', 'hc-origin', `${ctx.flowName} / ${ctx.groupName}`))
  hovercard.appendChild(head)

  const body = el('div', 'hc-body')
  appendDescriptionBody(body, ctx.tool)
  hovercard.appendChild(body)
}

function positionHovercard(rowEl: HTMLElement): void {
  const listRect = toolList.getBoundingClientRect()
  const rowRect = rowEl.getBoundingClientRect()
  if (listRect.width < 40 || listRect.height < 40) return

  const inset = 6
  const gap = 6
  const cardWidth = Math.max(180, Math.round(toolList.clientWidth - inset * 2))
  const cardLeft = Math.max(6, Math.round(listRect.left + inset))

  hovercard.style.left = `${cardLeft}px`
  hovercard.style.width = `${cardWidth}px`
  hovercard.style.top = '0px'
  hovercard.style.bottom = 'auto'
  hovercard.style.maxHeight = '220px'

  // Measure actual height cleanly before committing placement
  const wasHidden = hovercard.hidden
  if (wasHidden) {
    hovercard.style.visibility = 'hidden'
    hovercard.hidden = false
  }
  const cardHeight = Math.min(220, hovercard.scrollHeight || 120)
  if (wasHidden) {
    hovercard.hidden = true
    hovercard.style.visibility = ''
  }

  const spaceAbove = rowRect.top - gap - 6
  const spaceBelow = window.innerHeight - 30 - rowRect.bottom - gap

  // Prefer sitting right ABOVE the hovered row (6px away): leaves all rows below visible when scanning top->bottom!
  // Only flip right BELOW the hovered row if there isn't enough room above (e.g. top row with a long description).
  if (spaceAbove >= cardHeight || spaceAbove >= spaceBelow) {
    const clampedMax = Math.max(88, Math.min(220, Math.floor(spaceAbove)))
    const finalTop = Math.max(6, Math.round(rowRect.top - gap - Math.min(cardHeight, clampedMax)))
    hovercard.style.maxHeight = `${clampedMax}px`
    hovercard.style.top = `${finalTop}px`
    hovercard.dataset.placement = 'above'
  } else {
    const clampedMax = Math.max(88, Math.min(220, Math.floor(spaceBelow)))
    const finalTop = Math.round(rowRect.bottom + gap)
    hovercard.style.maxHeight = `${clampedMax}px`
    hovercard.style.top = `${finalTop}px`
    hovercard.dataset.placement = 'below'
  }
}

function showHovercard(ctx: ToolContext, rowEl: HTMLElement): void {
  cancelHoverHide()
  hoveredCtx = ctx
  hoveredRowEl = rowEl
  renderHovercardContent(ctx)
  positionHovercard(rowEl)
  if (hovercard.hidden) {
    hovercard.hidden = false
    hovercard.setAttribute('aria-hidden', 'false')
    void hovercard.offsetHeight
  }
  hovercard.classList.add('visible')
}

// =====================================================================
// Render Functions
// =====================================================================

function renderTopBar(): void {
  topRuleWrap.replaceChildren()
  topRuleWrap.appendChild(el('span', 'top-rule-label', '规则'))

  if (!state.rulePending || !state.activeFlow) {
    topRuleWrap.appendChild(el('span', 'top-rule-off', 'off'))
    return
  }

  if (state.activeFlow === 'off') {
    const btn = el('button', 'top-rule-active is-off-pending', '关闭规则 ×')
    btn.type = 'button'
    btn.title = '取消关闭规则的待发指令'
    btn.addEventListener('click', clearPendingRule)
    topRuleWrap.appendChild(btn)
    return
  }

  const label = state.activeLevel ? `${state.activeFlow} ${state.activeLevel}` : state.activeFlow
  const btn = el('button', 'top-rule-active', `${label} ×`)
  btn.type = 'button'
  btn.title = '点击关掉当前规则'
  btn.addEventListener('click', () => {
    state.activeFlow = 'off'
    state.activeLevel = ''
    state.rulePending = true
    render()
    void syncModelContext()
  })
  topRuleWrap.appendChild(btn)
}

function renderNoticeBar(): void {
  const errors = state.snapshot?.errors ?? []
  if (errors.length > 0) {
    noticeBar.hidden = false
    noticeBar.className = 'notice-bar'
    noticeBar.textContent = `清单有误：${errors.join('；')}`
    return
  }
  if (state.connected && !state.canUpdateContext) {
    noticeBar.hidden = false
    noticeBar.className = 'notice-bar info'
    noticeBar.textContent = '当前视图无对话上下文，请在对话侧边栏中打开 QuickBar。'
    return
  }
  noticeBar.hidden = true
  noticeBar.textContent = ''
}

function renderPendingBar(): void {
  const count = (state.rulePending ? 1 : 0) + state.picked.length
  if (count === 0) {
    pendingBar.hidden = true
    pendingBar.classList.remove('expanded')
    pendingBar.replaceChildren()
    return
  }

  pendingBar.hidden = false
  pendingBar.classList.toggle('expanded', state.pendingExpanded)
  pendingBar.replaceChildren()

  const head = el('div', 'pending-head')
  head.appendChild(el('span', 'pending-title', `附在下一条 (${count})`))

  const actions = el('div', 'pending-actions')
  if (count > 4) {
    const toggleBtn = el('button', 'pending-btn', state.pendingExpanded ? '收起' : '展开')
    toggleBtn.type = 'button'
    toggleBtn.addEventListener('click', () => {
      state.pendingExpanded = !state.pendingExpanded
      renderPendingBar()
    })
    actions.appendChild(toggleBtn)
  }
  const clearBtn = el('button', 'pending-btn', '清空')
  clearBtn.type = 'button'
  clearBtn.addEventListener('click', clearAllPending)
  actions.appendChild(clearBtn)
  head.appendChild(actions)
  pendingBar.appendChild(head)

  const chips = el('div', 'pending-chips qb-scroll')
  if (state.rulePending && state.activeFlow) {
    const chip = el('span', 'chip rule-chip')
    chip.appendChild(el('span', 'chip-text', formatRuleChipLabel()))
    const x = el('button', 'chip-x', '×')
    x.type = 'button'
    x.setAttribute('aria-label', '移除规则切换')
    x.addEventListener('click', clearPendingRule)
    chip.appendChild(x)
    chips.appendChild(chip)
  }

  for (const run of state.picked) {
    const chip = el('span', 'chip')
    const label = formatToolChipLabel(run)
    const t = el('span', 'chip-text', label)
    t.title = run
    chip.appendChild(t)
    const x = el('button', 'chip-x', '×')
    x.type = 'button'
    x.setAttribute('aria-label', `移除 ${label}`)
    x.addEventListener('click', () => toggleToolPick(run))
    chip.appendChild(x)
    chips.appendChild(chip)
  }
  pendingBar.appendChild(chips)
}

function renderRail(): void {
  const flows = state.snapshot?.flows ?? []
  const pickedSet = new Set(state.picked)
  railList.replaceChildren()

  const byKind = new Map<string, PanelFlow[]>()
  for (const f of flows) {
    const list = byKind.get(f.kind) ?? []
    list.push(f)
    byKind.set(f.kind, list)
  }

  for (const [kind, list] of byKind) {
    railList.appendChild(el('div', 'rail-kind', kind))
    for (const f of list) {
      const isViewing = f.name === state.viewFlow
      const isRuleOn = state.rulePending && state.activeFlow === f.name
      const pickedCount = allToolsOf(f).filter(t => pickedSet.has(t.run)).length

      const btn = el('button', `rail-item${isViewing ? ' active' : ''}${isRuleOn ? ' rule-on' : ''}`)
      btn.type = 'button'
      btn.title = f.about || f.name
      btn.setAttribute('aria-current', isViewing ? 'true' : 'false')
      btn.appendChild(el('span', 'rail-name', f.name))
      if (pickedCount > 0) btn.appendChild(el('span', 'badge', String(pickedCount)))
      btn.addEventListener('click', () => {
        state.viewFlow = f.name
        state.viewGroup = groupKeysOf(f)[0] ?? ''
        hideHovercard()
        render()
      })
      railList.appendChild(btn)
    }
  }

  const unsorted = state.snapshot?.unsorted ?? []
  if (unsorted.length > 0) {
    railFoot.hidden = false
    sortBtn.disabled = state.sorting
    sortBtn.textContent = state.sorting ? '整理中…' : '自动整理'
    sortBtn.title = `给 ${unsorted.length} 个未整理插件自动起短名并分组：${unsorted.map(u => u.name).join('、')}`
  } else {
    railFoot.hidden = true
  }
}

function renderMainHead(): void {
  mainHead.replaceChildren()
  const flow = findFlow(state.viewFlow)
  if (!flow) {
    mainHead.hidden = true
    return
  }
  mainHead.hidden = false

  const controls = el('div', 'main-controls')
  if (flow.hasRules) {
    const levels = flow.levels.length > 0 ? flow.levels : ['on']
    for (const lvl of levels) {
      const isOn = state.rulePending && state.activeFlow === flow.name && (flow.levels.length === 0 || state.activeLevel === lvl)
      const btn = el('button', `rule-btn${isOn ? ' on' : ''}`, lvl)
      btn.type = 'button'
      btn.setAttribute('aria-pressed', String(isOn))
      btn.title = isOn ? '点击关闭这套规则' : `为当前会话启用 ${flow.name}${flow.levels.length > 0 ? ' ' + lvl : ''} 规则`
      btn.addEventListener('click', () => toggleRuleLevel(flow, lvl))
      controls.appendChild(btn)
    }
    if (groupKeysOf(flow).length > 0) {
      controls.appendChild(el('span', 'v-tick'))
    }
  }

  const pickedSet = new Set(state.picked)
  for (const key of groupKeysOf(flow)) {
    const tools = toolsInGroup(flow, key)
    const pickedInGroup = tools.filter(t => pickedSet.has(t.run)).length
    const isActive = state.viewGroup === key

    const tab = el('button', `group-tab${isActive ? ' active' : ''}${pickedInGroup > 0 ? ' has-picked' : ''}`)
    tab.type = 'button'
    tab.setAttribute('role', 'tab')
    tab.setAttribute('aria-selected', String(isActive))
    tab.appendChild(el('span', undefined, groupDisplayName(key)))
    tab.appendChild(
      el('span', 'group-count', pickedInGroup > 0 ? `${pickedInGroup}/${tools.length}` : String(tools.length)),
    )
    tab.addEventListener('click', () => {
      state.viewGroup = key
      hideHovercard()
      render()
    })
    controls.appendChild(tab)
  }

  mainHead.appendChild(controls)
  if (flow.about) {
    const about = el('div', 'flow-about', flow.about)
    about.title = flow.about
    mainHead.appendChild(about)
  }
}

function renderToolList(): void {
  const prevScroll = toolList.scrollTop
  toolList.replaceChildren()

  if (!state.snapshot) {
    const empty = el('div', 'empty-state')
    empty.appendChild(el('div', undefined, state.connected ? '正在加载工作流与工具…' : '等待连接到 Antigravity…'))
    toolList.appendChild(empty)
    return
  }

  if (state.snapshot.flows.length === 0) {
    const empty = el('div', 'empty-state')
    empty.appendChild(el('div', undefined, '未发现任何插件或工作流清单'))
    empty.appendChild(el('div', 'empty-code', state.snapshot.configDir))
    toolList.appendChild(empty)
    return
  }

  const flow = findFlow(state.viewFlow)
  const tools = flow ? toolsInGroup(flow, state.viewGroup) : []
  if (!flow || tools.length === 0) {
    const empty = el('div', 'empty-state')
    empty.appendChild(el('div', undefined, '这个分组里没有工具'))
    toolList.appendChild(empty)
    return
  }

  const pickedSet = new Set(state.picked)
  const groupName = groupDisplayName(state.viewGroup)

  for (const tool of tools) {
    const isPicked = pickedSet.has(tool.run)
    const key = toolKey(flow.name, state.viewGroup, tool.run)
    const ctx: ToolContext = { key, flowName: flow.name, groupName, tool }

    const row = el('div', `tool-flat-row${isPicked ? ' picked' : ''}${!tool.available ? ' disabled' : ''}`)
    row.dataset.toolKey = key
    row.dataset.toolRun = tool.run

    row.addEventListener('mouseenter', () => showHovercard(ctx, row))
    row.addEventListener('mouseleave', () => scheduleHoverHide(key))

    const pickBtn = el('button', 'row-pick-btn')
    pickBtn.type = 'button'
    pickBtn.disabled = !tool.available
    pickBtn.setAttribute('aria-pressed', String(isPicked))
    pickBtn.addEventListener('click', () => {
      if (!tool.available) return
      toggleToolPick(tool.run)
    })
    pickBtn.addEventListener('focus', () => showHovercard(ctx, row))
    pickBtn.addEventListener('blur', () => scheduleHoverHide(key))

    pickBtn.appendChild(el('span', 'pick-mark', isPicked ? '✓' : '+'))

    const textCol = el('div', 'row-text')
    const head = el('div', 'tool-head-line')
    appendZeroDupTitle(head, tool)
    if (!tool.available) head.appendChild(el('span', 't-tag danger', '未安装'))
    textCol.appendChild(head)
    if (tool.hint.trim()) textCol.appendChild(el('div', 't-hint', tool.hint.trim()))

    pickBtn.appendChild(textCol)
    row.appendChild(pickBtn)
    toolList.appendChild(row)
  }

  toolList.scrollTop = prevScroll

  if (hoveredCtx && !hovercard.hidden) {
    const matched = toolList.querySelector(`[data-tool-key="${CSS.escape(hoveredCtx.key)}"]`) as HTMLElement | null
    if (matched) {
      hoveredRowEl = matched
      positionHovercard(matched)
    } else {
      hideHovercard()
    }
  }
}

function renderFooter(): void {
  statusText.textContent = state.status
  statusText.title = state.status
  statusText.className = `status-text${state.statusTone === 'error' ? ' error' : state.statusTone === 'ok' ? ' ok' : ''}`
}

function render(): void {
  renderTopBar()
  renderNoticeBar()
  renderPendingBar()
  renderRail()
  renderMainHead()
  renderToolList()
  renderFooter()
}

refreshBtn.addEventListener('click', () => void refreshCatalog(true))
sortBtn.addEventListener('click', () => void triggerAutoSort())

toolList.addEventListener('mouseleave', () => hideHovercard())
toolList.addEventListener('scroll', () => hideHovercard(), { passive: true })
window.addEventListener('resize', () => {
  if (hoveredRowEl && !hovercard.hidden) positionHovercard(hoveredRowEl)
})
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !hovercard.hidden) hideHovercard()
})

// Register MCP App handlers BEFORE app.connect() so no initial notification is missed.
app.ontoolinput = () => {
  if (!state.snapshot) setStatus('正在读取工作流清单…', 'normal')
}

app.ontoolresult = result => {
  if (result.isError) {
    setStatus('加载 QuickBar 失败', 'error')
    return
  }
  if (isCatalogSnapshot(result.structuredContent)) {
    const snap = result.structuredContent
    applySnapshot(snap, `已加载 ${snap.flows.length} 个工作流`)
  }
}

app.onhostcontextchanged = ctx => {
  applyTheme(ctx)
}

async function main(): Promise<void> {
  render()
  try {
    await app.connect()
    state.connected = true
    applyTheme(app.getHostContext())

    const caps = app.getHostCapabilities()
    state.canUpdateContext = Boolean(caps?.updateModelContext)
    state.canSendMessage = Boolean(caps?.message)

    renderNoticeBar()

    window.setTimeout(() => {
      if (state.snapshot === null && !state.refreshing && app.getHostCapabilities()?.serverTools) {
        void refreshCatalog(false)
      }
    }, 250)
  } catch (err) {
    setStatus(`连接宿主失败：${String(err)}`, 'error')
  }
}

void main()
