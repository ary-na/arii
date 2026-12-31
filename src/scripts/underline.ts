/**
 * The line under the open category and title. While a wheel turns it parts into
 * two, one under each. Once both have been still for a moment, the ends move back
 * together.
 */

type Span = { left: number; right: number }

const FOLLOW = 70 // how quickly the lines take the width of new words, in milliseconds
const STILL = 500 // how long both wheels must be still before the lines join, in milliseconds

const LONG = 100 // how long a line is in site.css, before it is stretched

const calm = matchMedia('(prefers-reduced-motion: reduce)')

export class Underline {
  #apart = 0 // 0 is one line, 1 is two
  #speed = 0
  #at: number[] = [] // the ends: left and right of one line, then of the other
  #running = false
  #time = 0
  #turned = 0 // when a wheel last moved
  #lines: HTMLElement[]

  constructor(
    readonly el: HTMLElement,
    /** Where the words above the two lines are. */
    readonly words: () => [Span, Span],
    readonly turning: () => boolean,
  ) {
    this.#lines = [...el.children] as HTMLElement[]
  }

  /** A wheel started to turn. */
  wake() {
    if (calm.matches || !this.#at.length) return this.fit()
    if (this.#running) return
    this.#running = true
    this.#time = this.#turned = performance.now()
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
    if (this.turning()) this.#turned = now
    const goal = now - this.#turned < STILL ? 1 : 0
    // it parts quickly, and takes its time to join
    const [pull, drag] = goal ? [220, 30] : [40, 12.5]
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
    this.el.style.opacity = `${1 - 0.7 * Math.min(1, Math.max(0, this.#apart))}`
    // only moved and stretched, which the graphics chip does by itself
    const put = (line: HTMLElement, from: number, to: number) =>
      (line.style.transform = `translateX(${from.toFixed(2)}px) scaleX(${((to - from) / LONG).toFixed(5)})`)
    put(this.#lines[0], a, half < 0.05 ? d : middle - half)
    put(this.#lines[1], middle + half, d)
  }
}
