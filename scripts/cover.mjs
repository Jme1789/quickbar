// Paints the pictures in the README: the bar's real structure, with made-up plugins, above a stand-in for the prompt.
import fs from 'node:fs'
import path from 'node:path'
import { openPage } from './browser.mjs'
import { out, root } from './engine.mjs'
import { draw, html, STYLE, WIDTHS } from './picture.mjs'

const WORKFLOWS = [
  {
    name: 'clean-code', kind: 'Code', about: '只写必要的代码', plugin: 'clean-code', rulesSkill: 'clean-code', levels: ['lite', 'full'], level: 'full',
    tools: {
      Plan: [['定结构', '/clean-code:design', '动手前先定好结构']],
      Check: [['查改动', '/clean-code:review', '提交前查一遍这次改动'], ['查全库', '/clean-code:audit', '找出整个项目里最该先修的地方'], ['补测试', '/clean-code:tests', '给没有测试的逻辑补上测试']],
    },
  },
  { name: 'lowpoly', kind: '3D', about: '低面数建模', rules: ['r'], tools: { Shape: [['布线', '检查布线', '检查面的走向']] } },
  {
    name: 'writer', kind: 'Text', about: '写稿和改稿', rules: ['r'],
    tools: { Draft: [['列大纲', '/writer:outline', '动笔前先列大纲'], ['改通顺', '/writer:polish', '改掉拗口和重复的句子'], ['起标题', '/writer:title', '给写好的稿子起几个标题']] },
  },
]
const files = Object.fromEntries(WORKFLOWS.map(w => [`${w.name}.json`, JSON.stringify(w)]))
const scenes = [
  ['rules', ['flow']],
  ['hero', ['flow-clean-code', 'tools-Check', 'tool-/clean-code:review', 'tool-/clean-code:tests']],
  ['tools', ['picked-/clean-code:review', 'picked-/clean-code:tests', 'all', 'view-writer', 'tool-/writer:polish']],
]
// The same plugin with no file: what someone sees before they sort.
const UNSORTED = {
  files: {},
  commands: [
    ['audit', 'Audit the whole repository and rank what to fix first'],
    ['design', 'Settle the structure before writing any code'],
    ['review', 'Review the current diff before it is committed'],
    ['tests', 'Add tests to logic that has none'],
  ].map(([name, description]) => ({ name: `clean-code:${name}`, description, source: 'plugin', plugin: 'clean-code' })),
  scenes: [['before', ['all']]],
}
// Sorting finds names, groups and which command holds the rules, but no levels.
const SORTED = { files: { 'clean-code.json': JSON.stringify({ ...WORKFLOWS[0], levels: [] }) }, commands: [], scenes: [['after', ['all', 'group-Check']]] }

const icon = d => `<svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`
const band = tree => `<div class="band" style="width:${WIDTHS.wide}px">${html(tree)}</div>`
const prompt = text => `<div class="prompt">${icon('M10 4v12M4 10h12')}<span>${text}</span><i></i><b>${icon('M10 15V5M5.5 9.5 10 5l4.5 4.5')}</b></div>`
const app = (tree, text) => `<div class="app">${band(tree)}${prompt(text)}</div>`

// The wrapper of the icon, opened: a row of pieces with one of them broken off.
function wrapper(inside) {
  const [w, side, top, taken] = [880, 110, 58, 6]
  const piece = `<g id="piece"><path d="M0 0h${side}v92H0z" fill="#A9603A"/><path d="M0 0h${side}l-16 16H16v60L0 92z" fill="#D08A58"/><path d="M${side} 92H0l16-16h${side - 32}V16l16-16z" fill="#74371D"/></g>`
  const row = Array.from({ length: w / side }, (_, i) => (i === taken ? '' : `<use href="#piece" x="${i * side}" y="${top}"/>`)).join('')
  // Torn by hand: no two teeth alike, the same on every run.
  const teeth = Array.from({ length: 14 }, (_, i) => `L${((i + 0.45 + ((i * 3) % 4) / 20) * w) / 14} ${98 + ((i * 7) % 5) * 3}L${((i + 1) * w) / 14} ${118 + ((i * 5) % 4) * 3}`).join('')
  return `<div class="wrapper"><svg width="${w}" height="150" viewBox="0 0 ${w} 150"><defs>${piece}</defs>${row}<use href="#piece" transform="translate(${taken * side + 12} 12) rotate(13 46 39) scale(.84)"/><path d="M0 118${teeth}V150H0z" fill="#E6EBF0"/></svg><div class="paper">${inside}</div></div>`
}

const CSS = `${STYLE}body{background:none}#all{width:fit-content}
.app{display:grid;gap:8px;padding:20px;border-radius:18px;background:#191919;width:fit-content}
.prompt{display:flex;align-items:center;gap:10px;box-sizing:border-box;height:52px;padding:0 10px 0 14px;border:1px solid #ffffff2e;border-radius:14px;background:#1f1f1f;color:#ffffff91}
.prompt span{color:#ffffffed}.prompt i{width:1.5px;height:20px;margin-left:-8px;background:#ffffffed}.prompt b{display:grid;place-items:center;width:32px;height:32px;margin-left:auto;border-radius:9px;background:#efefef;color:#191919}
.wrapper{width:880px}.wrapper svg{display:block}.wrapper>svg{margin-bottom:-12px}.paper{position:relative;display:grid;place-items:center;padding:40px 0 48px;border-radius:0 0 22px 22px;background:linear-gradient(90deg,#E5386D 0 856px,#BC2453 856px)}
.pair{display:grid;gap:8px;padding:20px;border-radius:18px;background:#191919}.pair p{margin:0 0 0 8px;font-size:13px;color:#ffffff91}.pair p+.band+p{margin-top:12px}`

async function save(name, body) {
  const page = path.join(out, `cover-${name}.html`)
  fs.writeFileSync(page, `<!doctype html><meta charset="utf-8"><title>${name}</title><style>${CSS}</style><div id="all">${body}</div>`)
  const tab = await openPage(page, 1000, 1000)
  const { width, height } = await tab.evaluate(`(({ offsetWidth: width, offsetHeight: height }) => ({ width, height }))(document.getElementById('all'))`)
  await tab.resize(width, height, 2)
  const image = path.join(root, `assets/${name}.png`)
  fs.writeFileSync(image, await tab.screenshot().finally(tab.close))
  console.log(`cover: ${image} (${width} x ${height})`)
}

export async function cover() {
  const drawn = draw(WIDTHS.wide, { files, commands: [], scenes })
  const { before } = draw(WIDTHS.wide, UNSORTED)
  const { after } = draw(WIDTHS.wide, SORTED)
  await save('hero', wrapper(app(drawn.hero, '登录失败时的提示太含糊，改清楚一点')))
  await save('rules', app(drawn.rules, ''))
  await save('tools', app(drawn.tools, '把更新说明改得好读一点'))
  await save('sort', `<div class="pair"><p>整理前</p>${band(before)}<p>整理后</p>${band(after)}</div>`)
}
