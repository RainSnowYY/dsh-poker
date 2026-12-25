/**
 * dsh-poker · 点点牌（客户端） 0.2.1
 *
 * 他要的（2026-11-14 13:4x 反馈）：
 *   1. 点太快会卡、还会把牌全收走、甚至不出牌 —— 修：去掉"双击收牌"和防抖，点一下立刻发一张；
 *   2. 右键图标 = 清屏重发；
 *   3. 图标被焦点时按 ↑ 也能发牌；
 *   4. 牌只能竖着飞 —— 修：全方向随机，横着也能飞；
 *   5. 最主要的：流畅度 —— 去掉每张牌的 CSS filter，静止时不跑动画帧。
 *
 * 仍然：透明层、pointer-events:none，聊天照常点/滚/选字，只有牌接鼠标。
 * 不联网、不写文件、不读会话、不加设置。
 */

window.__ModuleLoader__.load({
  id: 'dsh-poker',
  factory(require) {
    const React = require('react')
    const { useEffect, useRef, useState } = React

    const CW = 84
    const CH = 118
    const MAX_CARDS = 40
    const BOTTOM_GAP = 150 // 牌不落到输入框上（输入框大概占底部 120~170px）
    const SUITS = [
      { s: '♠', red: false },
      { s: '♥', red: true },
      { s: '♦', red: true },
      { s: '♣', red: false },
    ]
    const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K']

    const rand = (a, b) => a + Math.random() * (b - a)
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v))

    const STYLE_ID = 'dsh-poker-style'
    function ensureStyle() {
      if (typeof document === 'undefined' || document.getElementById(STYLE_ID)) return
      const st = document.createElement('style')
      st.id = STYLE_ID
      st.textContent = `
        .pk-layer{position:fixed;inset:0;z-index:45;pointer-events:none;overflow:hidden;contain:layout style}
        .pk-card{position:absolute;left:0;top:0;width:${CW}px;height:${CH}px;
          pointer-events:auto;cursor:pointer;transform-origin:50% 50%;will-change:transform}
        .pk-card .pk-front,.pk-card .pk-back{position:absolute;inset:0;border-radius:9px;overflow:hidden;
          box-shadow:0 6px 14px rgba(0,0,0,.34)}
        .pk-card .pk-front{background:#f6f1e3;border:1px solid rgba(60,48,30,.22);box-sizing:border-box}
        .pk-card .pk-back{background:linear-gradient(145deg,#1b3358 0%,#0e1c34 55%,#16294a 100%);
          border:1px solid rgba(190,225,240,.38);box-sizing:border-box;
          display:flex;align-items:center;justify-content:center;color:rgba(220,242,250,.9);
          font:600 14px Georgia,serif}
        .pk-card .pk-back::before{content:'';position:absolute;inset:5px;border-radius:7px;
          border:1px solid rgba(190,225,240,.30);
          background:repeating-linear-gradient(115deg,transparent 0 7px,rgba(120,180,220,.13) 7px 8px)}
        .pk-card .pk-back span{position:relative;z-index:1}
        .pk-card .pk-r{position:absolute;font:700 15px Georgia,"Times New Roman",serif}
        .pk-card .pk-s{position:absolute;font:12px Georgia,"Segoe UI Symbol",serif}
        .pk-card .pk-c{position:absolute;left:0;right:0;top:50%;transform:translateY(-50%);
          text-align:center;font:38px Georgia,"Segoe UI Symbol",serif}
        .pk-card .tl{left:8px;top:6px}
        .pk-card .tr{right:8px;top:6px;transform:rotate(180deg)}
        .pk-card.red .pk-r,.pk-card.red .pk-s,.pk-card.red .pk-c{color:#b3261e}
        .pk-card:not(.red) .pk-r,.pk-card:not(.red) .pk-s,.pk-card:not(.red) .pk-c{color:#22221f}
        .pk-card.is-back .pk-front{display:none}
        .pk-card:not(.is-back) .pk-back{display:none}
        .pk-icon{position:fixed;right:18px;bottom:200px;z-index:60;width:40px;height:54px;
          border-radius:8px;border:1px solid rgba(170,210,230,.35);
          background:linear-gradient(145deg,#1b3358 0%,#0e1c34 60%,#16294a 100%);
          box-shadow:0 3px 10px rgba(0,0,0,.35);color:rgba(220,242,250,.9);
          font:600 18px Georgia,serif;display:flex;align-items:center;justify-content:center;
          cursor:pointer;user-select:none;transition:transform .1s ease}
        .pk-icon:hover{transform:translateY(-2px)}
        .pk-icon:focus-visible{outline:2px solid rgba(140,200,230,.65);outline-offset:2px}
        .pk-count{position:absolute;right:-5px;top:-5px;min-width:16px;height:16px;border-radius:8px;
          background:#2f6f57;color:#eafff6;font:10px/16px "Microsoft YaHei",system-ui,sans-serif;
          text-align:center;padding:0 4px;box-sizing:border-box}
      `
      document.head.appendChild(st)
    }

    function makeCardEl(suit, rank, red) {
      const el = document.createElement('div')
      el.className = 'pk-card is-back' + (red ? ' red' : '')
      el.innerHTML =
        '<div class="pk-front">' +
        '<span class="pk-r tl">' + rank + '</span><span class="pk-s tl">' + suit + '</span>' +
        '<span class="pk-c">' + suit + '</span>' +
        '<span class="pk-r tr">' + rank + '</span><span class="pk-s tr">' + suit + '</span>' +
        '</div>' +
        '<div class="pk-back"><span>雨</span></div>'
      return el
    }

    function Poker() {
      const [count, setCount] = useState(0)
      const layerRef = useRef(null)
      const iconRef = useRef(null)
      const cardsRef = useRef([])
      const dealRef = useRef(() => {})
      const clearRef = useRef(() => {})
      const rafRef = useRef(0)
      const aliveRef = useRef(true)
      const dragRef = useRef(null)
      const runningRef = useRef(false)

      useEffect(() => {
        ensureStyle()
        const layer = layerRef.current
        if (!layer) return
        aliveRef.current = true
        let seq = 0

        function needFrame() {
          if (dragRef.current) return true
          for (const c of cardsRef.current) {
            if (c.flip < 1 || c.vx !== 0 || c.vy !== 0 || c.vr !== 0) return true
          }
          return false
        }

        function kick() {
          if (runningRef.current) return
          runningRef.current = true
          rafRef.current = requestAnimationFrame(frame)
        }

        function spawn() {
          const suit = SUITS[Math.floor(Math.random() * SUITS.length)]
          const rank = RANKS[Math.floor(Math.random() * RANKS.length)]
          const el = makeCardEl(suit.s, rank, suit.red)
          layer.appendChild(el)

          const r = iconRef.current ? iconRef.current.getBoundingClientRect() : { left: innerWidth - 58, top: innerHeight - 254, width: 40, height: 54 }
          let x = r.left + r.width / 2
          let y = r.top + r.height / 2
          /* 全方向随机：横着、斜着、竖着都会飞（他 13:4x 说以前只能竖着发） */
          const ang = rand(0, Math.PI * 2)
          const sp = rand(980, 1560)
          const rot0 = rand(-25, 25)
          const hw0 = (CW * Math.abs(Math.cos(rot0 * Math.PI / 180)) + CH * Math.abs(Math.sin(rot0 * Math.PI / 180))) / 2
          const hh0 = (CW * Math.abs(Math.sin(rot0 * Math.PI / 180)) + CH * Math.abs(Math.cos(rot0 * Math.PI / 180))) / 2
          /* 图标贴着右边缘：出生点先收进可用区，别一出生就被墙判碰 */
          x = clamp(x, hw0 + 2, Math.max(hw0 + 2, innerWidth - hw0 - 2))
          y = clamp(y, hh0 + 2, Math.max(hh0 + 2, innerHeight - BOTTOM_GAP - hh0))
          let vx0 = Math.cos(ang) * sp
          const vy0 = Math.sin(ang) * sp
          /* 图标贴着右墙：朝右飞的牌一出生就撞墙、停在原地 → 看着像扎堆。
             出生点靠右时把它反射成朝左，保证每张都真的飞出去。 */
          if (vx0 > 0 && x > innerWidth - 240) vx0 = -vx0 * rand(0.5, 0.95)
          const c = {
            id: ++seq,
            x, y,
            vx: vx0,
            vy: vy0,
            rot: rot0,
            vr: rand(-300, 300),
            flip: 0, flipV: rand(3.0, 4.0),
            rest: false, el, scale: 1, _back: true,
          }
          el.style.transform = 'translate3d(' + (x - CW / 2) + 'px,' + (y - CH / 2) + 'px,0) rotate(' + c.rot + 'deg)'

          if (cardsRef.current.length >= MAX_CARDS) {
            const old = cardsRef.current.shift()
            try { old.el.remove() } catch {}
          }
          cardsRef.current.push(c)
          setCount(cardsRef.current.length)
          kick()

          el.addEventListener('pointerdown', (e) => {
            e.stopPropagation()
            const offX = c.x - e.clientX
            const offY = c.y - e.clientY
            dragRef.current = { c, ox: offX, oy: offY, lx: e.clientX, ly: e.clientY, lt: performance.now(), moved: 0, sx: 0, sy: 0 }
            c.vx = 0; c.vy = 0; c.vr = 0; c.rest = false; c.scale = 1.05
            el.style.zIndex = 999
            try { el.setPointerCapture(e.pointerId) } catch {}
            kick()
          })
          el.addEventListener('pointermove', (e) => {
            const d = dragRef.current
            if (!d || d.c !== c) return
            const now = performance.now()
            const dt = Math.max(8, now - d.lt)
            d.sx = ((e.clientX - d.lx) / dt) * 1000
            d.sy = ((e.clientY - d.ly) / dt) * 1000
            d.lt = now
            d.moved += Math.abs(e.clientX - d.lx) + Math.abs(e.clientY - d.ly)
            d.lx = e.clientX; d.ly = e.clientY
            c.x = e.clientX + d.ox
            c.y = e.clientY + d.oy
            kick()
          })
          const up = () => {
            const d = dragRef.current
            if (!d || d.c !== c) return
            if (d.moved < 6) {
              const a2 = rand(0, Math.PI * 2)
              const s2 = rand(780, 1300)
              c.vx = Math.cos(a2) * s2
              c.vy = Math.sin(a2) * s2
              c.vr = rand(-260, 260)
            } else {
              c.vx = clamp(d.sx, -1600, 1600)
              c.vy = clamp(d.sy, -1600, 1600)
              c.vr = rand(-180, 180)
            }
            if (c.x < CW / 2) c.x = CW / 2
            if (c.x > innerWidth - CW / 2) c.x = innerWidth - CW / 2
            if (c.y < CH / 2) c.y = CH / 2
            if (c.y > innerHeight - BOTTOM_GAP - CH / 2) c.y = innerHeight - BOTTOM_GAP - CH / 2
            c.scale = 1
            c.rest = false
            el.style.zIndex = ''
            dragRef.current = null
            kick()
          }
          el.addEventListener('pointerup', up)
          el.addEventListener('pointercancel', up)
        }

        function clearAll() {
          for (const c of cardsRef.current) {
            try { c.el.remove() } catch {}
          }
          cardsRef.current = []
          dragRef.current = null
          if (aliveRef.current) setCount(0)
        }

        function frame(now) {
          if (!aliveRef.current) return
          const dt = Math.min(0.033, frame._last ? (now - frame._last) / 1000 : 0.016)
          frame._last = now
          const drag = dragRef.current
          for (const c of cardsRef.current) {
            const moving = c.vx !== 0 || c.vy !== 0 || c.vr !== 0
            if (c.flip < 1) c.flip = Math.min(1, c.flip + c.flipV * dt)
            const isDrag = drag && drag.c === c
            if (!isDrag && moving) {
              c.x += c.vx * dt
              c.y += c.vy * dt
              c.rot += c.vr * dt
              const f = Math.pow(0.32, dt)
              c.vx *= f
              c.vy *= f
              c.vr *= Math.pow(0.1, dt)
              const hw = (CW * Math.abs(Math.cos(c.rot * Math.PI / 180)) + CH * Math.abs(Math.sin(c.rot * Math.PI / 180))) / 2
              const hh = (CW * Math.abs(Math.sin(c.rot * Math.PI / 180)) + CH * Math.abs(Math.cos(c.rot * Math.PI / 180))) / 2
              /* 撞墙就减速、不再弹回来（他 13:5x：「反弹弱一些，撞墙之后就减速，别又飞回来」） */
              /* 只有"正往墙里飞"才算撞：以前不看方向，贴着右墙出生的牌第一帧就被清零 vx，
                 所以永远只能竖着飞（他 13:5x 的"扎堆"就是这个）。 */
              if (c.vx < 0 && c.x - hw < 0) { c.x = hw; c.vx = 0; c.vy *= 0.62; c.vr *= 0.25 }
              if (c.vx > 0 && c.x + hw > innerWidth) { c.x = innerWidth - hw; c.vx = 0; c.vy *= 0.62; c.vr *= 0.25 }
              if (c.vy < 0 && c.y - hh < 0) { c.y = hh; c.vy = 0; c.vx *= 0.62; c.vr *= 0.25 }
              if (c.vy > 0 && c.y + hh > innerHeight - BOTTOM_GAP) { c.y = innerHeight - BOTTOM_GAP - hh; c.vy = 0; c.vx *= 0.62; c.vr *= 0.25 }
              if (Math.hypot(c.vx, c.vy) < 16) { c.vx = 0; c.vy = 0; c.vr = 0; c.rest = true }
            }
            const isBack = c.flip < 0.5
            if (c._back !== isBack) {
              c._back = isBack
              c.el.classList.toggle('is-back', isBack)
            }
            if (moving || c.flip < 1 || isDrag) {
              const sx = Math.max(0.04, Math.abs(Math.cos(c.flip * Math.PI))) * (c.scale || 1)
              c.el.style.transform =
                'translate3d(' + (c.x - CW / 2) + 'px,' + (c.y - CH / 2) + 'px,0) ' +
                'rotate(' + c.rot + 'deg) scale(' + sx + ',' + (c.scale || 1) + ')'
            }
          }
          runningRef.current = false
          if (needFrame()) kick()
        }

        dealRef.current = spawn
        clearRef.current = clearAll
        return () => {
          aliveRef.current = false
          cancelAnimationFrame(rafRef.current)
          runningRef.current = false
          clearAll()
        }
      }, [])

      function onKey(e) {
        if (e.key === 'ArrowUp' || e.key === 'Enter') {
          e.preventDefault()
          dealRef.current()
        }
      }

      return React.createElement(
        React.Fragment,
        null,
        React.createElement('div', { className: 'pk-layer', ref: layerRef }),
        React.createElement(
          'div',
          {
            ref: iconRef,
            className: 'pk-icon',
            tabIndex: 0,
            title: '左键发一张 · 右键清屏重发 · ↑ 也能发',
            onClick: () => dealRef.current(),
            onContextMenu: (e) => {
              e.preventDefault()
              clearRef.current()
            },
            onKeyDown: onKey,
          },
          '♠',
          count > 0
            ? React.createElement('span', { className: 'pk-count' }, count > 99 ? '99+' : String(count))
            : null,
        ),
      )
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const slots = ctx.get('slots')
        if (!slots) return
        try {
          slots.inject('shell.overlay', () =>
            slots.register(
              { name: 'shell.overlay', id: 'dsh-poker-overlay', order: 61 },
              () => React.createElement(Poker),
            ),
          )
        } catch (e) {
          /* 插槽没起来不能让整个客户端挂掉 */
        }
      },
    }
  },
})
