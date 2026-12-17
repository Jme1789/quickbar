import { expect, test } from 'claude-code/testing'

import { byKind, foundFlows, levelOf, namedFlow, parseFlow, rulesText, sortedFile, withCommands, withoutPlugins } from '../hooks/flows'

const modeling = parseFlow('\uFEFF{"name":"建模","kind":"3D","rules":["先搭大形","再加细节"],"tools":{"Shape":[["布线","检查布线"],["坏的"]],"空":[]}}')
const pony = parseFlow('{"name":"ponytail","plugin":"ponytail","rulesSkill":"ponytail","levels":["lite","full"],"level":"full"}')

test('a file needs only a name, and wrong parts are left out', () => {
  expect(modeling.rules).toBe('先搭大形\n再加细节')
  expect(modeling.groups).toEqual({ Shape: [{ nick: '布线', run: '检查布线', hint: '' }] })
  expect(modeling.level).toBe('')
  expect(parseFlow('{"name":"x","level":"nope","levels":["a"]}').level).toBe('a')
  expect(() => parseFlow('{"kind":"3D"}')).toThrow('name')
  expect(() => parseFlow('{')).toThrow()
})

const commands = [
  { name: 'new:a', description: 'A', source: 'plugin', plugin: 'new' },
  { name: 'new:b', description: 'B', source: 'plugin', plugin: 'new' },
  { name: 'new:mode', description: 'Mode', source: 'plugin', plugin: 'new' },
  { name: 'ponytail:x', description: 'X', source: 'plugin', plugin: 'ponytail' },
  { name: 'study', description: 'S', source: 'user' },
  { name: 'help', description: 'H', source: 'builtin' },
]

test('what no file describes is found: plugins and own skills, not the built-in commands', () => {
  const found = foundFlows(commands, [pony])
  expect(found.map(f => f.name)).toEqual(['new', '我的技能'])
  expect(found[1]?.groups).toEqual({ Commands: [{ nick: '', run: '/study', hint: 'S' }] })
})

test('a file keeps its short names, gets the full descriptions, and loses no command', () => {
  const f = withCommands(parseFlow('{"name":"n","plugin":"new","rulesSkill":"mode","tools":{"Do":[["做","/a","h"]]}}'), commands)
  expect(f.groups).toEqual({ Do: [{ nick: '做', run: '/a', hint: 'h', full: 'A' }] })
  expect(f.more.map(t => t.run)).toEqual(['/new:b'])
})

test('the sorted file holds only real commands, each once, and reads as a workflow', () => {
  const tool = (run: string) => ({ run, nick: '名', hint: 'h' })
  const answer = { kind: 'Code', about: 'x', rules: 'new:mode', groups: [{ name: 'Do', tools: [tool('/new:a'), tool('/new:a'), tool('/made:up'), tool('/new:mode')] }] }
  const own = commands.filter(c => c.plugin === 'new')
  const sorted = parseFlow(sortedFile('new', own, `Here:\n${JSON.stringify(answer)}\n`))
  expect(sorted.groups).toEqual({ Do: [{ nick: '名', run: '/new:a', hint: 'h' }] })
  expect(sorted.rulesSkill).toBe('mode')
  expect(foundFlows(commands, [pony], [sorted])[0]?.isSorted).toBe(true)
  expect(() => sortedFile('new', own, '{"groups":[]}')).toThrow()
  expect(() => sortedFile('new', own, 'sorry')).toThrow()
})

test('workflows of one kind stand together', () => {
  const of = (name: string, kind: string) => parseFlow(JSON.stringify({ name, kind }))
  expect(byKind([of('a', 'Code'), of('b', '3D'), of('c', 'Code')]).map(f => f.name)).toEqual(['a', 'c', 'b'])
})

test('a message names a workflow only when it opens with it', () => {
  const flows = [pony, modeling]
  expect(namedFlow('用Ponytail 改', flows)?.name).toBe('ponytail')
  expect(namedFlow('用 建模，做把椅子', flows)?.name).toBe('建模')
  expect(namedFlow('用 ponytail:review 看看', flows)).toBe(undefined)
  expect(namedFlow('解释一下 ponytail', flows)).toBe(undefined)
})

test('rules carry the skill, the own text and the level, each only where there is one', () => {
  expect(rulesText(pony, 'SKILL', 'lite')).toContain('SKILL\n\nCurrent ponytail level: lite.')
  expect(levelOf(pony, 'gone')).toBe('full')
  expect(rulesText(modeling, '', '').endsWith('先搭大形\n再加细节')).toBe(true)
})

test('the listings lose the described plugins and nothing else', () => {
  expect(withoutPlugins('a\n- pony:x: one\n- other: pony: two', ['pony'])).toBe('a\n- other: pony: two')
  expect(withoutPlugins('New agent types:\n- pony:y: two', ['pony'])).toBe(null)
  expect(withoutPlugins('no list here', ['pony'])).toBe('no list here')
})
