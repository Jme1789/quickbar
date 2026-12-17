// Moves a real pointer up through every list of tools, as a person looking for one does. Each row must show its own card on the
// way, and whatever is above the list must stay within reach.
import fs from 'node:fs'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { openPage } from './browser.mjs'
import { out } from './engine.mjs'
import { CARDS, draw, html, STYLE, WIDTHS } from './picture.mjs'

const WINDOW = { width: 900, height: 720 }

// The bar where the app has it, on top of the prompt and no higher than the app lets it be. Only one list at a time.
function writePage(scenes) {
  const file = path.join(out, 'hover.html')
  const bands = scenes.map(s => `<div class="band" hidden style="width:${s.width}px;margin-left:40px">${s.body}</div>`)
  fs.writeFileSync(
    file,
    `<!doctype html><meta charset="utf-8"><style>${STYLE}.band{max-height:260px;overflow:hidden auto}[hidden]{display:none}body{height:100vh;display:flex;flex-direction:column;justify-content:flex-end}</style>${bands.join('')}<div style="height:130px"></div><script>${CARDS}
const bands = [...document.querySelectorAll('.band')]
const middle = e => { const r = e.getBoundingClientRect(); return { y: r.top + r.height / 2, left: r.left + 12, center: r.left + r.width / 2 } }
const rows = band => [...band.querySelectorAll('[data-box]:has([popover])')]
const rowButton = row => row.querySelector('button')
const others = band => [...band.querySelectorAll('button')].filter(b => !b.closest('[data-box]:has([popover])'))
const isSeen = (band, e) => { const r = e.getBoundingClientRect(), b = band.getBoundingClientRect(); return r.top >= b.top && r.bottom <= b.bottom }
function show(i, end) { bands.forEach((b, k) => (b.hidden = k !== i)); bands[i].scrollTop = end ? 9999 : 0; return { seenRows: rows(bands[i]).map(r => isSeen(bands[i], rowButton(r))), seenOthers: others(bands[i]).map(b => isSeen(bands[i], b)), rows: rows(bands[i]).map(r => middle(rowButton(r))), others: others(bands[i]).map(middle) } }
// Which rows' cards are up, and whether the pointer really is on what it was moved to.
const shownCards = i => rows(bands[i]).flatMap((r, k) => (r.querySelector('[popover]').matches(':popover-open') ? [k] : []))
const isOnRow = (i, k, x, y) => rowButton(rows(bands[i])[k]).contains(document.elementFromPoint(x, y))
const isOnOther = (i, k, x, y) => others(bands[i])[k].contains(document.elementFromPoint(x, y))
</script>`,
  )
  return file
}

async function check(page, scenes) {
  const problems = []
  let checked = 0
  for (const [i, scene] of scenes.entries()) {
    // The whole list, first scrolled to its start, then to its end.
    for (const [side, end] of [['left', false], ['center', true]]) {
      const { rows, others, seenRows, seenOthers } = await page.evaluate(`show(${i}, ${end})`)
      const top = seenRows.indexOf(true)
      if (top === -1) continue
      let y = WINDOW.height - 10
      const go = async (x, to) => {
        for (; Math.abs(to - y) > 4; y += Math.sign(to - y) * 4) await page.move(x, y)
        y = to
        await page.move(x, y)
        await wait(200)
      }
      for (const [k, row] of [...rows.entries()].reverse()) {
        if (!seenRows[k]) continue
        await go(row[side], row.y)
        const cards = await page.evaluate(`shownCards(${i})`)
        const isOn = await page.evaluate(`isOnRow(${i}, ${k}, ${row[side]}, ${row.y})`)
        if (!isOn || cards.join() !== String(k)) problems.push(`${scene.name}: at row ${k + 1} the card of row ${cards.map(c => c + 1)} shows`)
        checked++
      }
      // On to the buttons above the list.
      for (const [k, o] of others.entries()) {
        if (!seenOthers[k] || o.y > rows[top].y) continue
        await go(rows[top][side], rows[top].y)
        await go(o.center, o.y)
        if (!(await page.evaluate(`isOnOther(${i}, ${k}, ${o.center}, ${o.y})`))) problems.push(`${scene.name}: a card covers button ${k + 1} above the list`)
        checked++
      }
    }
  }
  return { problems, checked }
}

export async function hover() {
  const scenes = Object.entries(WIDTHS).flatMap(([size, width]) =>
    Object.entries(draw(width))
      .map(([name, tree]) => ({ name: `${name}, ${size}`, width, body: html(tree) }))
      .filter(s => s.body.includes('popover')),
  )
  const page = await openPage(writePage(scenes), WINDOW.width, WINDOW.height)
  return check(page, scenes).finally(page.close)
}
