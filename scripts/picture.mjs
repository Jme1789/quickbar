// Paints the bar's real structure by the desktop app's own layout rules (read from app 19.9903), wide and narrow, with many
// workflows. A stand-in for looking at the app: spacing and overflow are true, colors are close.
import fs from 'node:fs'
import path from 'node:path'
import { openPage } from './browser.mjs'
import { copyPlugin, fixtures, out, root, run } from './engine.mjs'

export const WIDTHS = { wide: 738, narrow: 440 }
// Presses, then a picture under that name.
const SCENES = [
  ['off', []],
  ['list', ['flow']],
  ['alpha', ['flow-alpha']],
  ['all', ['all', 'view-beta', 'group-Build', 'tool-/beta:teach?']],
  ['found plugin', ['view-found']],
  ['many groups', ['view-uikit']],
  ['beta', ['view-beta', 'all-beta-on', 'all']],
  ['tools', ['tools-Build']],
  ['picked', ['tool-/beta:a-command-with-a-rather-long-name', 'flow', 'flow-uikit', 'tools-Layout', 'tool-/uikit:tool-1', 'tool-/uikit:tool-2', 'tool-/uikit:tool-3']],
]

// The picture in the README: made-up workflows that show what the bar is for.
const COVER = {
  files: {
    'clean-code.json': JSON.stringify({ name: 'clean-code', kind: 'Code', about: '只写必要的代码', rules: ['r'], levels: ['lite', 'full'], level: 'full', tools: {
      Plan: [['定结构', '/clean-code:design', '动手前先定好结构']],
      Check: [['查改动', '/clean-code:review', '提交前查一遍这次改动'], ['查全库', '/clean-code:audit', '找出整个项目里最该先修的地方'], ['补测试', '/clean-code:tests', '给没有测试的逻辑补上测试']],
    } }),
    'lowpoly.json': JSON.stringify({ name: 'lowpoly', kind: '3D', about: '低面数建模', rules: ['r'], tools: { Shape: [['布线', '检查布线', '检查面的走向']] } }),
    'writer.json': JSON.stringify({ name: 'writer', kind: 'Text', about: '写稿和改稿', rules: ['r'], tools: { Draft: [['大纲', '/writer:outline', '先列大纲']] } }),
  },
  commands: [],
  scenes: [
    ['选一套规则', ['flow']],
    ['只用这套规则', ['flow-clean-code']],
    ['点选工具，附在下一条消息上', ['all', 'view-clean-code', 'group-Check', 'tool-/clean-code:review', 'tool-/clean-code:tests']],
  ],
}

function testFiles() {
  const dir = path.join(fixtures, 'quickbar')
  const all = Object.fromEntries(fs.readdirSync(dir).map(n => [n, fs.readFileSync(path.join(dir, n), 'utf8')]))
  const tools = Array.from({ length: 4 }, (_, i) => [`工具${i + 1}`, `/uikit:tool-${i + 1}`, '一句说明'])
  const groups = ['Research', 'Layout', 'Typography', 'Color', 'Motion', 'Components', 'Handoff', 'Review']
  const manyGroups = JSON.stringify({ name: 'uikit', kind: 'Design', about: '示例', rules: ['r'], tools: Object.fromEntries(groups.map(g => [g, tools])) })
  for (const [name, kind] of [['hardsurface', '3D'], ['uikit', 'Design'], ['scriptwriter', 'Text']]) {
    all[`${name}.json`] = name === 'uikit' ? manyGroups : JSON.stringify({ name, kind, about: '示例', rules: ['r'], tools: { Draft: [['大纲', `/${name}:outline`, '先列大纲']] } })
  }
  return all
}

const long = 'A long description a plugin wrote for itself, which no row has room for. '
const COMMANDS = ['beta:a-command-with-a-rather-long-name', ...Array.from({ length: 12 }, (_, i) => `found:tool-${i + 1}`)].map((name, i) => ({
  name,
  description: long.repeat(1 + ((i * 5) % 14)),
  source: 'plugin',
  plugin: name.split(':')[0],
}))

// The test kit can draw the bar but not save a file, so the drawing comes back inside an error.
export function draw(width, { files, commands, scenes: list } = { files: testFiles(), commands: COMMANDS, scenes: SCENES }) {
  const bodyColumns = Math.floor((width - 16) / CH)
  const dir = path.join(out, 'picture')
  copyPlugin(dir)
  const scenes = list.map(
    ([name, presses]) =>
      `${presses.map(k => `  await ui.press({ key: ${JSON.stringify(k.replace(/\?$/, ''))} })${k.endsWith('?') ? '.catch(() => undefined)' : ''}`).join('\n')}\n  out[${JSON.stringify(name)}] = await ui.drawn()`,
  )
  fs.writeFileSync(
    path.join(dir, 'hooks/draw.test.tsx'),
    `import { mock, test } from 'claude-code/testing'
const FILES: Record<string, string> = ${JSON.stringify(files)}
test('draw', async ($, on) => {
  mock.env(on, { HOME: '/home' })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('fs.list', (_, e) => ({ value: /[\\\\/]auto$/.test(e.path) ? [] : Object.keys(FILES).map(name => ({ name, type: 'file' as const })) }) as never)
  on('fs.read', (_, e) => ({ value: FILES[e.path.split(/[\\\\/]/).pop() ?? ''] ?? '' }))
  on('command.list', () => ({ value: ${JSON.stringify(commands)} }) as never)
  await $.session.start({ cwd: '/proj', surface: 'desktop', isInteractive: true })
  const ui = (await $.ui.mount({ plugin: 'quickbar', component: 'AbovePrompt', surface: 'desktop', props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, bodyColumns: ${bodyColumns}, scroll: { offset: 0, bodyRows: 10 }, view: { isScrolledBack: false } } } as never)) as any
  const out: Record<string, unknown> = {}
${scenes.join('\n')}
  throw new Error('@@' + JSON.stringify(out) + '@@')
})
`,
  )
  const { text } = run(['plugin', 'test', dir])
  const drawn = text.match(/@@(\{[\s\S]*?\})@@/)
  if (!drawn) throw new Error(text)
  return JSON.parse(drawn[1])
}

const CH = 8.6
const STEP = { gap: { xs: 8, sm: 12, md: 16 }, pad: { xs: 6, sm: 8, md: 10 } }
const COLOR = { inactive: '#ffffff91', success: '#7cc65a', promptBorder: '#ffffff2e' }
const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])
const size = (v, unit) => (typeof v === 'number' ? `${v * unit}px` : v)
const space = (v, unit, kind) => (typeof v === 'string' ? `${STEP[kind][v]}px` : size(v, unit))
const css = o =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => `${k}:${v}`)
    .join(';')

export function html(n) {
  if (Array.isArray(n)) return n.map(html).join('')
  if (n === null || n === undefined || n === false) return ''
  if (typeof n !== 'object') return esc(n)
  const p = n.props ?? {}
  const inside = html(n.children ?? [])
  if (n.type === 'Box') {
    // A hidden box that shows on hover is the app's floating card.
    if (p.display === 'none') return `<div popover="manual">${inside}</div>`
    const holds = (n.children ?? []).some(c => c?.props?.position === 'absolute')
    const style = css({
      position: p.position ?? (holds ? 'relative' : undefined),
      top: size(p.top, 20),
      bottom: size(p.bottom, 20),
      left: size(p.left, CH),
      right: size(p.right, CH),
      'flex-direction': p.flexDirection,
      'flex-grow': p.flexGrow,
      'flex-shrink': p.flexShrink,
      'flex-wrap': p.flexWrap,
      'align-items': p.alignItems,
      'justify-content': p.justifyContent,
      'column-gap': space(p.columnGap ?? p.gap, CH, 'gap'),
      'row-gap': space(p.rowGap ?? p.gap, 10, 'gap'),
      width: size(p.width, CH),
      height: size(p.height, 20),
      'min-width': size(p.minWidth, CH),
      'min-height': size(p.minHeight, 20),
      'padding-left': space(p.paddingLeft ?? p.paddingX, CH, 'pad'),
      'padding-right': space(p.paddingRight ?? p.paddingX, CH, 'pad'),
      'background-color': COLOR[p.backgroundColor] ?? p.backgroundColor,
    })
    return `<div class="box ${(p.flexDirection ?? 'row') === 'row' ? 'row' : ''}" style="${style}"${n.key === undefined && p.key === undefined ? '' : ' data-box'}>${inside}</div>`
  }
  if (n.type === 'Text') {
    const color = p.dimColor ? COLOR.inactive : (COLOR[p.color] ?? p.color)
    return `<span class="${p.wrap === 'truncate-end' ? 'cut' : 'text'}" style="${css({ color, 'font-weight': p.weight === 'semibold' ? 600 : undefined })}">${inside}</span>`
  }
  if (n.type !== 'Button') return ''
  const isCard = JSON.stringify(n.children ?? []).includes('"Box"')
  const look = [p.plain ? 'plain' : 'raised', p.variant === 'primary' && 'primary', p.dimColor && 'dim', isCard && 'card'].filter(Boolean).join(' ')
  return `<button class="${look}"><span class="${isCard ? 'held' : 'label'}">${isCard ? inside : esc(p.label)}</span></button>`
}

export const STYLE = `body{background:#191919;color:#ffffffed;font:400 14px/20px "Anthropic Sans","Segoe UI","Microsoft YaHei",sans-serif;margin:0}
p{margin:0 0 4px;color:#777;font-size:12px}.band{box-sizing:border-box;background:#262626;border-radius:10px;padding:5px 8px}
.box{display:flex;box-sizing:border-box}button{font:inherit;color:#ffffffed;display:inline-flex;flex-shrink:0;align-items:center;justify-content:center;box-sizing:border-box;width:fit-content;max-width:100%;min-width:0;margin:0;border:0;padding:0;background:none;white-space:nowrap}
.row>span,.row>button{align-self:center}.label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:pre}.raised{height:28px;padding:4px 10px;border-radius:8px;background:#ffffff26}.primary{background:#efefef;color:#191919;font-weight:500}.plain{min-height:20px;padding:0 6px;border-radius:6px}.plain:hover{background:#ffffff1a}.dim{color:#ffffff91}
.card{display:flex;flex-shrink:1;align-self:auto;align-items:stretch;width:auto;min-width:auto;height:auto;padding:0;text-align:start}.held{display:flex;flex:auto;flex-direction:column;white-space:pre-wrap;overflow-wrap:break-word}.held>*{max-width:100%}
.text{white-space:pre-wrap;overflow-wrap:anywhere}.cut{display:inline-block;max-width:100%;min-width:0;white-space:pre;overflow:hidden;text-overflow:ellipsis}
[popover]{position:fixed;inset:auto;margin:0;border:0;box-sizing:border-box;max-width:360px;width:max-content;padding:10px 12px;color:inherit;background:#303030;border-radius:12px;box-shadow:0 0 0 1px #ffffff1f,0 8px 24px #0006}[popover]:popover-open{display:flex;flex-direction:column;row-gap:10px}`

// The app's own rules for its floating cards: where one goes, and that resting on it counts as resting on the box it belongs to.
export const CARDS = `for (const card of document.querySelectorAll('[popover]')) {
  const box = card.parentElement.closest('[data-box]')
  let isShown = false
  let timer
  box.show = () => {
    clearTimeout(timer)
    if (isShown) return
    isShown = true
    card.style.maxHeight = ''
    card.showPopover()
    const at = box.getBoundingClientRect()
    const height = card.getBoundingClientRect().height
    const above = at.top - 16
    const below = innerHeight - at.bottom - 16
    const isBelow = height > above && (height <= below || below > above)
    const shown = Math.min(height, Math.max(0, isBelow ? below : above))
    if (shown < height) Object.assign(card.style, { maxHeight: shown + 'px', overflowY: 'auto' })
    card.style.top = Math.max(8, Math.min(isBelow ? at.bottom + 8 : at.top - 8 - shown, innerHeight - 8 - shown)) + 'px'
    card.style.left = Math.max(8, Math.min(at.left, innerWidth - card.getBoundingClientRect().width - 8)) + 'px'
  }
  box.addEventListener('pointerenter', box.show)
  box.addEventListener('pointerleave', () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      isShown = false
      card.hidePopover()
    }, 150)
  })
}`

export async function picture() {
  const columns = Object.entries(WIDTHS).map(([name, width]) => {
    const bands = Object.entries(draw(width)).map(([scene, tree]) => {
      const body = html(tree)
      const room = body.includes('popover') ? 260 : 0
      return `<div style="padding-top:${room}px"><p>${scene}</p><div class="band" style="width:${width}px">${body}</div></div>`
    })
    return `<div style="display:grid;gap:16px"><p>${name}, ${width}px</p>${bands.join('')}</div>`
  })
  const first = `for (const band of document.querySelectorAll('.band')) band.querySelector('[data-box]:has([popover])')?.show()`
  const page = path.join(out, 'bar.html')
  fs.writeFileSync(
    page,
    `<!doctype html><meta charset="utf-8"><title>bar</title><style>${STYLE}</style><div style="display:flex;gap:24px;padding:10px;align-items:flex-start">${columns.join('')}</div><script>${CARDS}\n${first}</script>`,
  )
  const tab = await openPage(page, 1240, 3300)
  const image = path.join(out, 'bar.png')
  fs.writeFileSync(image, await tab.screenshot().finally(tab.close))
  console.log(`picture: ${image}`)
}

export async function cover() {
  const width = WIDTHS.wide
  const bands = Object.entries(draw(width, COVER)).map(([scene, tree]) => `<div><p>${scene}</p><div class="band" style="width:${width}px">${html(tree)}</div></div>`)
  const page = path.join(out, 'cover.html')
  fs.writeFileSync(page, `<!doctype html><meta charset="utf-8"><title>cover</title><style>${STYLE}</style><div id="all" style="display:grid;gap:20px;padding:24px;width:fit-content">${bands.join('')}</div>`)
  const tab = await openPage(page, width + 48, 1000)
  await tab.resize(width + 48, await tab.evaluate(`document.getElementById('all').offsetHeight`), 2)
  const image = path.join(root, 'assets/bar.png')
  fs.writeFileSync(image, await tab.screenshot().finally(tab.close))
  console.log(`cover: ${image}`)
}
