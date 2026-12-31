/**
 * The bubble around the open category and title. While a wheel turns it pinches
 * and breaks into two drops, one around each, and when they stop the drops run
 * back together like water.
 *
 * The outline is worked out rather than blurred: two drops with a gap between
 * them, joined by a neck. `pull` is how far they reach for each other. Where
 * their faces are closer than that, the neck fills the gap.
 */

type Span = { left: number; right: number }

const FOLLOW = 70 // how quickly the drops take the width of new words, in milliseconds

const calm = matchMedia('(prefers-reduced-motion: reduce)')

export class Bubble {
  #split = 0 // 0 is one bubble, 1 is two drops
  #speed = 0
  #at: number[] = [] // the edges: left and right of one drop, then of the other
  #running = false
  #time = 0
  #path: SVGPathElement

  constructor(
    readonly el: SVGSVGElement,
    /** Where the two drops are. */
    readonly drops: () => [Span, Span],
    readonly turning: () => boolean,
  ) {
    this.#path = el.querySelector('path')!
  }

  /** Something moved or changed size. */
  wake() {
    if (calm.matches || !this.#at.length) return this.fit()
    if (this.#running) return
    this.#running = true
    this.#time = performance.now()
    requestAnimationFrame(this.#frame)
  }

  /** Go straight to where the words are. */
  fit() {
    this.#at = this.#goal()
    this.#draw()
  }

  #goal() {
    const [a, b] = this.drops()
    return [a.left, a.right, b.left, b.right]
  }

  #frame = (now: number) => {
    const goal = this.turning() ? 1 : 0
    // it breaks quickly, and takes its time to join
    const [pull, drag] = goal ? [150, 20] : [75, 11]
    const ms = Math.min(50, Math.max(0, now - this.#time))
    this.#time = now
    for (let left = ms; left > 0; left -= 4) {
      const dt = Math.min(4, left) / 1000
      this.#speed += (pull * (goal - this.#split) - drag * this.#speed) * dt
      this.#split += this.#speed * dt
    }
    const ease = 1 - Math.exp(-ms / FOLLOW)
    let off = Math.abs(this.#split) + Math.abs(this.#speed) / 10
    this.#goal().forEach((x, i) => {
      this.#at[i] += (x - this.#at[i]) * ease
      off = Math.max(off, Math.abs(x - this.#at[i]) / 100)
    })
    if (goal || off > 0.002) {
      this.#draw()
      requestAnimationFrame(this.#frame)
    } else {
      this.#running = false
      this.#split = this.#speed = 0
      this.fit()
    }
  }

  #draw() {
    const h = this.el.clientHeight
    if (!h) return
    const r = h / 2
    const [a, b, c, d] = this.#at
    const x = (b + c) / 2
    const split = Math.max(0, this.#split)
    const apart = Math.max(0, (c - b) / 2) * split
    const pull = (r + 1) * Math.max(0, 1 - split) ** 2 + 1.5

    /** Half the width of the gap between the drops, `y` from the top. */
    const open = (y: number) => {
      const face = apart + r - Math.sqrt(Math.max(0, r * r - (y - r) ** 2))
      if (face >= 2 * pull) return face
      return 2 * Math.sqrt(Math.max(0, pull * (face - pull)))
    }

    const left: string[] = [] // the face of the left drop, from the top down
    const right: string[] = []
    let neck: [number, number] | null = null
    const rows = Math.ceil(h) * 2
    for (let i = 0; i <= rows; i++) {
      // closer together at the top and bottom, where the curve is flat
      const y = r - r * Math.cos((i / rows) * Math.PI)
      const o = open(y)
      if (o <= 0) neck = [neck?.[0] ?? i, i]
      left.push(`${(x - o).toFixed(2)} ${y.toFixed(2)}`)
      right.push(`${(x + o).toFixed(2)} ${y.toFixed(2)}`)
    }

    const west = `L${a + r} ${h}A${r} ${r} 0 0 1 ${a + r} 0`
    const east = `L${d - r} 0A${r} ${r} 0 0 1 ${d - r} ${h}`
    const line = (points: string[]) => points.map((p) => `L${p}`).join('')
    this.#path.setAttribute(
      'd',
      neck
        ? // down the top of the neck and out again, round the right, and the same below
          `M${left[0]}${line(left.slice(1, neck[0] + 1))}` +
            line(right.slice(0, neck[0]).reverse()) +
            east +
            line(right.slice(neck[1]).reverse()) +
            line(left.slice(neck[1])) +
            `${west}Z`
        : `M${left[0]}${line(left.slice(1))}${west}Z` +
            `M${right[0]}${east}${line([...right].reverse())}Z`,
    )
    // it wobbles a little as it breaks and joins
    const wobble = Math.max(-1, Math.min(1, this.#speed / 6)) * 0.07
    this.el.style.scale = wobble ? `1 ${(1 - wobble).toFixed(4)}` : ''
  }
}
