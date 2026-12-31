/**
 * The line under the open category and title. While a wheel turns it parts into
 * two, one under each, and when both have stopped the two ends run back together.
 */

type Span = { left: number; right: number }

const FOLLOW = 70 // how quickly the lines take the width of new words, in milliseconds

const calm = matchMedia('(prefers-reduced-motion: reduce)')

export class Underline {
  #apart = 0 // 0 is one line, 1 is two
  #speed = 0
  #at: number[] = [] // the ends: left and right of one line, then of the other
  #running = false
  #time = 0
  #path: SVGPathElement

  constructor(
    readonly el: SVGSVGElement,
    /** Where the words above the two lines are. */
    readonly words: () => [Span, Span],
    readonly turning: () => boolean,
  ) {
    this.#path = el.querySelector('path')!
  }

  /** A wheel started to turn. */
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
    const [a, b] = this.words()
    return [a.left, a.right, b.left, b.right]
  }

  #frame = (now: number) => {
    const goal = this.turning() ? 1 : 0
    // it parts quickly, and takes its time to join
    const [pull, drag] = goal ? [220, 30] : [90, 17]
    const ms = Math.min(50, Math.max(0, now - this.#time))
    this.#time = now
    for (let left = ms; left > 0; left -= 4) {
      const dt = Math.min(4, left) / 1000
      this.#speed += (pull * (goal - this.#apart) - drag * this.#speed) * dt
      this.#apart += this.#speed * dt
    }
    const ease = 1 - Math.exp(-ms / FOLLOW)
    let off = Math.abs(this.#apart) + Math.abs(this.#speed) / 10
    this.#goal().forEach((x, i) => {
      this.#at[i] += (x - this.#at[i]) * ease
      off = Math.max(off, Math.abs(x - this.#at[i]) / 100)
    })
    if (goal || off > 0.002) {
      this.#draw()
      requestAnimationFrame(this.#frame)
    } else {
      this.#running = false
      this.#apart = this.#speed = 0
      this.fit()
    }
  }

  #draw() {
    const [a, b, c, d] = this.#at
    const middle = (b + c) / 2
    const half = ((c - b) / 2) * Math.max(0, this.#apart)
    // faint while words pass through it, so it never looks like a strikethrough
    this.#path.style.opacity = `${1 - 0.7 * Math.min(1, Math.max(0, this.#apart))}`
    this.#path.setAttribute(
      'd',
      `M${a} 1H${(middle - half).toFixed(2)}M${(middle + half).toFixed(2)} 1H${d}`,
    )
  }
}
