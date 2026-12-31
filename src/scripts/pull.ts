/**
 * The firm pull that opens the closed wheel on narrow screens. Scrolling back to the
 * top of a page stops there. Only a new pull that starts at the top counts, and it
 * has to go far enough. Let go before that and the page springs back.
 */

const FAR = 110 // how far a finger has to pull, in pixels
const TURNS = 240 // the same for a mouse wheel or trackpad
const GIVE = 44 // the most the page moves under the finger

const calm = matchMedia('(prefers-reduced-motion: reduce)')

export function pull(
  el: HTMLElement,
  /** Whether there is a closed wheel to open. */
  held: () => boolean,
  open: () => void,
) {
  const atTop = () => el.scrollTop <= 0

  // ---- a finger ----

  let from: { x: number; y: number } | null = null
  let state: 'ready' | 'pulling' | 'done' = 'ready'
  let moved = 0

  const letGo = () => {
    from = null
    if (!moved) return
    const back = [
      { transform: `translateY(${moved}px)` },
      { transform: 'none' },
    ]
    moved = 0
    el.style.transform = ''
    if (!calm.matches)
      el.animate(back, { duration: 320, easing: 'cubic-bezier(.2, .9, .3, 1)' })
  }

  el.addEventListener(
    'touchstart',
    (e) => {
      letGo()
      state = 'ready'
      if (e.touches.length === 1 && held() && atTop())
        from = { x: e.touches[0].clientX, y: e.touches[0].clientY }
    },
    { passive: true },
  )
  el.addEventListener(
    'touchmove',
    (e) => {
      if (!from) return
      const x = e.touches[0].clientX - from.x
      const y = e.touches[0].clientY - from.y
      if (state === 'ready') {
        if (!x && !y) return
        // reading on, or moving something sideways
        if (e.touches.length > 1 || y < Math.abs(x)) return letGo()
        state = 'pulling'
      }
      // some browsers have already begun to stretch the page by themselves
      const ours = e.cancelable
      if (ours) e.preventDefault()
      if (state === 'done') return
      if (y > FAR) {
        state = 'done'
        const start = from
        letGo()
        from = start // the rest of this pull does nothing
        open()
      } else if (ours) {
        moved = GIVE * (1 - Math.exp(-Math.max(0, y) / 70))
        el.style.transform = `translateY(${moved.toFixed(1)}px)`
      }
    },
    { passive: false },
  )
  el.addEventListener('touchend', letGo)
  el.addEventListener('touchcancel', letGo)

  // ---- a mouse wheel or trackpad ----

  let last = 0
  let fresh = false
  let turned = 0
  el.addEventListener(
    'wheel',
    (e) => {
      const quiet = e.timeStamp - last
      last = e.timeStamp
      if (!held() || !atTop() || e.deltaY > 0) {
        fresh = false
        turned = 0
        return
      }
      // what is left of the scroll that got here does not count
      if (quiet > 180) fresh = true
      if (quiet > 600) turned = 0
      if (!fresh) return
      turned -= e.deltaY * (e.deltaMode ? 30 : 1)
      if (turned <= TURNS) return
      fresh = false
      turned = 0
      open()
    },
    { passive: true },
  )

  // ---- keys ----

  el.addEventListener('keydown', (e) => {
    if (e.repeat || !held() || !atTop()) return
    if (['ArrowUp', 'PageUp', 'Home'].includes(e.key)) open()
  })
}
