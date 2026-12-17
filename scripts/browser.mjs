// Opens a page in a hidden Edge or Chrome and drives it with a real pointer, with nothing to install.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { browser, out } from './engine.mjs'

export async function openPage(file, width, height) {
  const exe = browser()
  if (!exe) throw new Error('Neither Edge nor Chrome was found.')
  const profile = path.join(out, 'browser')
  const portFile = path.join(profile, 'DevToolsActivePort')
  fs.rmSync(portFile, { force: true })
  spawn(exe, ['--headless', '--disable-gpu', '--no-first-run', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'])
  for (let i = 0; !fs.existsSync(portFile); i++) {
    if (i === 100) throw new Error('The browser did not start.')
    await wait(100)
  }
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0]
  const pages = await (await fetch(`http://127.0.0.1:${port}/json`)).json()
  const socket = new WebSocket(pages.find(p => p.type === 'page').webSocketDebuggerUrl)
  await new Promise((resolve, reject) => Object.assign(socket, { onopen: resolve, onerror: reject }))

  const waiting = new Map()
  let id = 0
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data)
    waiting.get(m.id)?.(m)
    waiting.delete(m.id)
  }
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      waiting.set(++id, m => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)))
      socket.send(JSON.stringify({ id, method, params }))
    })
  const evaluate = async expression => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }
  const resize = (w, h, deviceScaleFactor = 1) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor, mobile: false })
  await resize(width, height)
  // Where a page paints no background, its picture is see-through.
  await send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } })
  await send('Page.navigate', { url: `file:///${file.replaceAll('\\', '/')}` })
  while (!(await evaluate(`document.readyState === 'complete' && location.protocol === 'file:'`))) await wait(50)
  return {
    evaluate,
    resize,
    move: (x, y) => send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y }),
    screenshot: async () => Buffer.from((await send('Page.captureScreenshot')).data, 'base64'),
    close: async () => {
      const closed = new Promise(resolve => (socket.onclose = resolve))
      // The browser goes away without an answer to this one.
      void send('Browser.close')
      await closed
    },
  }
}
