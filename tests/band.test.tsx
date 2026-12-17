import { expect, mock, test } from 'claude-code/testing'

const BAND = {
  plugin: 'quickbar',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 10,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 10 },
    view: { isScrolledBack: false },
  },
} as const

const FILES: Record<string, string> = {
  'pony.json': '{"name":"pony","kind":"Code","levels":["lite","full"],"level":"full","rules":"r","tools":{"Inspect":[["挑刺","/pony-review","h"]]}}',
  'stack.json': '{"name":"stack","kind":"Code","rules":"r","tools":{"Learn":[["教学","/stack:teach","h"]],"Ask":[["问","先复述一遍","h"]]}}',
  'broken.json': '{',
}

test('one row, whatever the number of workflows, on every surface', async ($, on) => {
  mock.env(on, { HOME: '/home' })
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('fs.list', (_, e) => ({ value: /[\\/]auto$/.test(e.path) ? [] : Object.keys(FILES).map(name => ({ name, type: 'file' as const })) }) as never)
  on('fs.read', (_, e) => ({ value: FILES[e.path.split(/[\\/]/).pop() ?? ''] ?? '' }))
  on('command.list', () => ({
    value: [
      { name: 'new:go', description: 'Go', source: 'plugin' as const, plugin: 'new' },
      { name: 'stack:teach', description: 'The whole description', source: 'plugin' as const, plugin: 'stack' },
    ],
  }))
  const toasts: string[] = []
  on('ui.toast', (_, e) => {
    toasts.push(JSON.stringify(e))
    return { value: undefined } as never
  })
  await $.session.start({ cwd: '/proj', surface: 'desktop', isInteractive: true })
  expect(toasts.length).toBe(1)
  expect(toasts[0]).toContain('broken.json')

  for (const surface of ['terminal', 'desktop', 'vscode', 'mobile'] as const) {
    const ui = await $.ui.mount({ ...BAND, surface } as Parameters<typeof $.ui.mount>[0])
    const has = async (key: string) => (await ui.find({ key })) !== undefined
    const isOn = async (key: string) => (await ui.find({ key }))?.props.variant === 'primary'

    // Nothing chosen: the name and All, no tools.
    expect((await ui.find({ key: 'flow' }))?.text).toContain('off')
    expect(await has('tools-Inspect')).toBe(false)

    // Choosing from the list closes it, takes the default level and shows that workflow's groups alone.
    await ui.press({ key: 'flow' })
    expect(await has('flow-new')).toBe(true)
    await ui.press({ key: 'flow-pony' })
    expect(await has('flow-stack')).toBe(false)
    expect(await isOn('level-pony-full')).toBe(true)
    expect(await has('tools-Inspect')).toBe(true)
    expect(await has('tools-Learn')).toBe(false)
    await ui.press({ key: 'level-pony-lite' })
    expect(await isOn('level-pony-lite')).toBe(true)
    expect(await isOn('level-pony-full')).toBe(false)

    // All opens at the workflow in force; looking at another, and picking its tool, leaves the rules alone.
    await ui.press({ key: 'all' })
    expect(await has('tool-/pony-review')).toBe(true)
    await ui.press({ key: 'view-stack' })
    // The desktop floats the command's own full description over a row.
    expect(JSON.stringify(await ui.drawn()).includes('The whole description')).toBe(surface === 'desktop')
    await ui.press({ key: 'group-Ask' })
    await ui.press({ key: 'tool-先复述一遍' })
    expect((await ui.find({ key: 'picked-先复述一遍' }))?.text).toContain('问')
    expect(await isOn('level-pony-lite')).toBe(true)
    await ui.press({ key: 'view-new' })
    expect(await has('tool-/new:go')).toBe(true)
    // Something found is not sorted yet, so the button for that is there.
    expect(await has('sort')).toBe(true)

    // Pressing on switches to the other workflow, pressing it again switches all rules off.
    await ui.press({ key: 'view-stack' })
    await ui.press({ key: 'all-stack-on' })
    expect(await isOn('level-stack-on')).toBe(true)
    expect(await has('level-pony-lite')).toBe(false)
    await ui.press({ key: 'level-stack-on' })
    expect((await ui.find({ key: 'flow' }))?.text).toContain('off')

    await ui.press({ key: 'picked-先复述一遍' })
    await ui.press({ key: 'all' })
    expect(await has('view-stack')).toBe(false)
    await ui.unmount()
  }
})
