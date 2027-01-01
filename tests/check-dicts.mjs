import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const src = readFileSync(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'client.js'), 'utf8')
let captured = null
class FakeComponent { constructor(props) { this.props = props } }
const fakeReact = new Proxy({ createElement: () => null, Component: FakeComponent, useId: () => 'r0' }, {
  get(target, prop) { return prop in target ? target[prop] : () => null },
})
const fakeReactDOM = { createPortal: (x) => x }
globalThis.window = { __ModuleLoader__: { load(reg) { captured = reg } }, addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: false }) }
globalThis.document = { baseURI: 'http://127.0.0.1:9086/', hidden: false, addEventListener() {}, removeEventListener() {}, getElementById: () => null, body: { appendChild() {} }, createElement: () => ({ click() {}, remove() {} }) }
globalThis.fetch = async () => ({ ok: true, json: async () => ({ ok: true, data: {} }) })

const replaced = src.replace('const ZH = {', 'globalThis.__ZH = {').replace('const EN = {', 'globalThis.__EN = {')
try {
  new Function(replaced)()
  const mod = captured.factory((id) => (id === 'react' ? fakeReact : fakeReactDOM))
  const zh = globalThis.__ZH
  const en = globalThis.__EN
  const zhKeys = Object.keys(zh)
  const enKeys = Object.keys(en)
  const missingZh = enKeys.filter((k) => !(k in zh))
  const missingEn = zhKeys.filter((k) => !(k in en))
  console.log('ZH keys', zhKeys.length, 'EN keys', enKeys.length)
  console.log('missing in ZH:', missingZh)
  console.log('missing in EN:', missingEn)

  const used = new Set()
  for (const m of src.matchAll(/(?:\btr|format\(t,)\(\s*'([^']+)'/g)) used.add(m[1])
  for (const m of src.matchAll(/\bt\(\s*'([^']+)'/g)) used.add(m[1])
  // dynamic prefixes
  for (let i = 0; i < 8; i++) { used.add(`suggest.${i}`); used.add(`suggest.${i}.notes`) }
  for (let i = 0; i < 6; i++) used.add(`quote.${i}`)
  for (const r of ['overdue', 'dueToday', 'dueSoon', 'highPriority', 'pinned', 'any']) used.add(`pick.reason.${r}`)
  for (const p of ['morning', 'afternoon', 'evening']) used.add(`page.subtitle.${p}`)
  const missingUsedZh = [...used].filter((k) => !(k in zh))
  const missingUsedEn = [...used].filter((k) => !(k in en))
  console.log('used keys', used.size)
  console.log('used but missing in ZH:', missingUsedZh)
  console.log('used but missing in EN:', missingUsedEn)
  const unused = zhKeys.filter((k) => !used.has(k) && !['panel'].includes(k))
  console.log('defined but unused (zh):', unused)
  console.log('exports:', Object.keys(mod), 'inject:', mod.inject)
} catch (e) {
  console.error('EVAL FAILED:', e.stack)
}
