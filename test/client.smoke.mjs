/**
 * dsh-poker 客户端冒烟：node test/client.smoke.mjs
 *
 * 没有真 React、没有 DOM，但能挡下：插件没注册、图标没渲染、容器/图标结构丢了。
 * 真 DOM/动画/拖拽在本地用 React UMD + Playwright 验过（见 README 与任务记录）：
 *   点 4 下 → 4 张牌；拖一张能动；双击图标 → 0 张；页面无报错。
 */
import fs from 'node:fs'
import vm from 'node:vm'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const file = path.join(here, '..', 'client.js')
const code = fs.readFileSync(file, 'utf8')

let factory = null
let loadedId = ''
const comps = {}
const registered = []

const ReactStub = {
  Fragment: Symbol('Fragment'),
  createElement: (type, props, ...kids) => ({ type, props: props || {}, kids }),
  useState: (v) => [v, () => {}],
  useEffect: () => {},
  useRef: (v) => ({ current: v === undefined ? null : v }),
}
const sandbox = {
  window: { __ModuleLoader__: { load: (o) => ((loadedId = o.id), (factory = o.factory)) } },
  document: { getElementById: () => null, createElement: () => ({ style: {}, classList: { toggle() {} }, appendChild() {} }), head: { appendChild() {} } },
  console,
  setTimeout,
  clearTimeout,
  requestAnimationFrame: () => 1,
  cancelAnimationFrame: () => {},
  innerWidth: 1200,
  innerHeight: 800,
}
vm.createContext(sandbox)
vm.runInContext(code, sandbox, { filename: file })
if (!factory) throw new Error('没拿到 factory（__ModuleLoader__.load 没被调用）')

const slots = {
  inject: (n, cb) => {
    registered.push(n)
    cb()
  },
  register: (meta, comp) => {
    if (!meta || !meta.id) throw new Error('插槽没给 id：' + JSON.stringify(meta))
    registered.push(meta.name + '#' + meta.id)
    if (comp) comps[meta.name + '#' + meta.id] = comp
  },
}
factory((n) => {
  if (n === 'react') return ReactStub
  throw new Error('意外的 require：' + n)
}).apply({ get: (k) => (k === 'slots' ? slots : null) })

const assert = (c, m) => {
  if (!c) throw new Error(m)
}
assert(loadedId === 'dsh-poker', 'loader id 不对：' + loadedId)
assert(registered.indexOf('shell.overlay') >= 0, '没 inject shell.overlay')
const comp = comps['shell.overlay#dsh-poker-overlay']
assert(typeof comp === 'function', 'shell.overlay 没注册组件')

function render() {
  let e = comp()
  while (e && typeof e.type === 'function') e = e.type(e.props || {})
  return e
}
function nodes(el, out = []) {
  if (!el || typeof el !== 'object') return out
  out.push(el)
  ;(el.kids || []).forEach((k) => {
    if (Array.isArray(k)) k.forEach((x) => nodes(x, out))
    else nodes(k, out)
  })
  return out
}
function texts(el, out = []) {
  if (el === null || el === undefined) return out
  if (typeof el === 'string' || typeof el === 'number') {
    out.push(String(el))
    return out
  }
  if (typeof el !== 'object') return out
  ;(el.kids || []).forEach((k) => {
    if (Array.isArray(k)) k.forEach((x) => texts(x, out))
    else texts(k, out)
  })
  return out
}

const tree = render()
const all = nodes(tree)
const classes = all.map((x) => (x.props && x.props.className) || '').join(' ')
assert(classes.indexOf('pk-layer') >= 0, '没有透明的牌层 pk-layer')
assert(classes.indexOf('pk-icon') >= 0, '没有小牌堆图标 pk-icon')
assert(classes.indexOf('pk-layer') < classes.indexOf('pk-icon'), '层应该在图标前面渲染')
assert(!classes.includes('pk-card'), '初始不该有牌（还没点）')
const t = texts(tree).join(' ')
assert(t.indexOf('♠') >= 0, '图标上没有 ♠')
const icon = all.find((x) => x.props && x.props.className === 'pk-icon')
assert(icon, '找不到 pk-icon')
assert(icon.props.tabIndex === 0, '图标不能聚焦（↑ 发牌需要）')
assert(icon.props.onKeyDown && icon.props.onContextMenu, '没接键盘/右键')
assert(String(icon.props.title).indexOf('右键清屏') >= 0, '图标没有右键说明')
assert(all.every((x) => x.type !== 'canvas'), '0.2.1 不该再有 canvas 发牌台')
assert(!all.some((x) => x.props && x.props.onDoubleClick), '不该再挂双击（点太快会被误收）')

console.log('注册：', registered.join('  '))
console.log('结构 OK：透明层 + 图标（无 canvas、无背景）')
