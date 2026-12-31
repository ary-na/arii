/**
 * A wheel you can turn: the things on it sit on a drum, each in its own notch.
 * It is drawn by hand on every frame, so scrolling, dragging, touch, clicks and
 * whole new sets of items all move the same drum. Positions are counted in items.
 */

const STEP = (14 * Math.PI) / 180 // the angle between two items
const FADE = 0.6 // how much further one goes before it is gone
const EYE = 900 // how far away the eye is, in pixels

const PUSH = 150 // how far to scroll, in pixels, to turn it by one
const DRAG = 1.25 // how far to drag, in items, to turn it by one
const GRIP = 3.4 // how firmly a notch holds: 1 is a smooth wheel
const COAST = 240 // how long a throw takes to run down, in milliseconds
const FLING = 325 // how long a flick of a finger runs on, in milliseconds
const BOUNCE = 20 // the fastest it runs into an end, in items a second
const ROLL = 4 // the least it rolls to bring on a new set
const QUARTER = Math.round(Math.PI / 2 / STEP) // a quarter of the way round
const PULL = 62 // the spring it rolls on: how hard it pulls
const SLOW = 14 // and how much it is held back
const RUSH = 28 // the fastest it goes round, in items a second

/** What a finger does to the wheel. It has no notches to push through. */
type Touch = {
  pull: number // how far the finger has moved it, also past an end
  pos: number // where the finger has it, or where it runs to after letting go
  down: boolean
  speed: number // in items a second
  time: number // how long it takes to run down, or 0 to fall into place
}

const calm = matchMedia('(prefers-reduced-motion: reduce)')

type Events = {
  /** The item in the middle changed. `aimed` when a click or key is behind it. */
  pass(i: number, way: number, aimed: boolean): void
  /** It started to turn. */
  start(): void
  /** It came to a stop. */
  rest(): void
  tick(): void
  /** True while it cannot be turned. */
  closed(): boolean
}

/** One step of a spring that pulls `x` to 0, no faster than `most`. */
function spring(
  x: number,
  v: number,
  ms: number,
  pull: number,
  drag: number,
  most = Infinity,
) {
  for (let left = ms / 1000; left > 0; left -= 0.004) {
    const dt = Math.min(0.004, left)
    v += (-pull * x - drag * v) * dt
    v = Math.max(-most, Math.min(most, v))
    x += v * dt
  }
  return [x, v]
}

/**
 * The way a new set rolls onto the wheel, for other things to move along with:
 * the same spring and curve. `way` is 1 for things that come up from below, -1 for
 * down from above. `size` is 1 for a full roll and less for a quick, small one.
 */
export function rollOn(way: number, size: number) {
  const turn = 0.3 + 0.75 * size // where it starts, in radians round the drum
  const radius = 170
  const frames: Keyframe[] = []
  let [left, speed] = [1, 0]
  for (let ms = 0; ms <= 800; ms += 20) {
    const angle = left * turn
    const y = Math.sin(angle) * radius * way
    const z = (Math.cos(angle) - 1) * radius
    frames.push({
      opacity: Math.min(1, 1 - (Math.abs(left) * 1.25 - 0.25) * size),
      transform: `perspective(${EYE}px) translateY(${y.toFixed(1)}px) translateZ(${z.toFixed(1)}px) rotateX(${(-angle * way).toFixed(4)}rad)`,
    })
    ;[left, speed] = spring(left, speed, 20, PULL, SLOW)
  }
  frames.push({ opacity: 1, transform: 'none' })
  return { frames, duration: 200 + 620 * size }
}

/** Hold back anything close to a notch, and hurry through the gap between two. */
function notch(hand: number) {
  const i = Math.round(hand)
  const off = hand - i
  return i + (Math.sign(off) * (2 * Math.abs(off)) ** GRIP) / 2
}

const LAST = 1.5 // the furthest a finger can pull it past an end, in items

/** Past an end the wheel gives less and less. */
const stretch = (by: number) =>
  Math.sign(by) * LAST * (1 - 1 / ((0.55 * Math.abs(by)) / LAST + 1))
/** How far it was pulled to be stretched this far. */
const loosen = (by: number) => {
  const part = Math.min(0.95, Math.abs(by) / LAST)
  return (Math.sign(by) * LAST * (1 / (1 - part) - 1)) / 0.55
}

export class Dial {
  at: number // the item in the middle
  dragged = false // so that letting go does not count as a click

  #pos: number // what is in the middle, with fractions
  #aim = -1 // where a click or key is taking it
  #speed = 0
  #hand: { to: number; pushed: number } | null = null
  #touch: Touch | null = null
  #trail: { y: number; time: number }[] = [] // where the finger was lately
  #grab: { y: number; from: number; speed: number; time: number } | null = null
  #roll: {
    way: number
    left: number // how far there is still to roll
    speed: number
    far: number
    pos: number // where the new set was put
    edge: number // the new item that comes on first
    strip: { copy: HTMLElement; d: number }[] // what goes by before that
  } | null = null

  #row = 1
  #middle = 0
  #left = 0
  #wide = 0
  #reach = 0 // whole items that show either side of the middle
  #seen: HTMLElement[] = []
  #fitted = new WeakSet<Element>()
  #words = new WeakMap<Element, { left: number; right: number }>()
  #running = false
  #time = 0

  constructor(
    readonly el: HTMLElement,
    public items: HTMLElement[],
    at: number,
    readonly on: Events,
    readonly most: number, // items to show either side of the middle, if they fit
  ) {
    this.at = this.#pos = Math.max(0, at)
    new ResizeObserver(() => this.measure(false)).observe(el)
    document.fonts?.ready.then(() => this.measure())
    this.#listen()
  }

  /** `all` when the text can have changed size, not only the room around it. */
  measure(all = true) {
    this.#row = this.items[0]?.offsetHeight || this.#row
    this.#middle = this.el.clientHeight / 2
    this.#left = this.el.offsetLeft
    const wide = this.el.clientWidth
    if (all || wide !== this.#wide) {
      this.#wide = wide
      this.#fitted = new WeakSet()
      this.#fit([...this.el.children] as HTMLElement[])
    }
    // only show what fits whole; the padding is room kept for what is around it
    const style = getComputedStyle(this.el)
    const room =
      this.#middle -
      Math.max(parseFloat(style.paddingTop), parseFloat(style.paddingBottom))
    this.#reach = this.most
    while (this.#reach > 0 && this.#edge(this.#reach) > room) this.#reach--
    this.#draw()
  }

  /** Where the words in the middle start and end, from the left of the list. */
  get words() {
    const item = this.items[this.at]
    if (item && !this.#fitted.has(item)) this.#fit([item])
    const { left = 0, right = 0 } = this.#words.get(item) ?? {}
    return {
      left: this.#left + left,
      right: this.#left + right,
    }
  }

  get turning() {
    return this.#running
  }

  /** The item it is on, or on its way to. */
  get goal() {
    return this.#aim < 0 ? this.at : this.#aim
  }

  clamp(i: number) {
    return Math.max(0, Math.min(this.items.length - 1, i))
  }

  /** Turn to an item. */
  spin(i: number) {
    if (this.#touch) this.#speed = 0
    this.#hand = this.#grab = this.#touch = null
    this.#aim = i
    if (calm.matches) this.#pos = i
    this.#run()
  }

  /**
   * Put a new set on the drum, with item `at` in the middle. The drum goes a
   * quarter of the way round, with `others` going by, and stops on the new set. `way`
   * is 1 for up, -1 for down, 0 for no roll.
   */
  set(items: HTMLElement[], at: number, way: number, others = this.items) {
    // what is showing now, drawn with copies, as a title can be in both sets
    const strip =
      way && !calm.matches && !this.on.closed()
        ? this.#showing().map(({ item, d }) => ({ copy: this.#copy(item), d }))
        : []
    const speed = this.#roll?.way === way ? this.#roll.speed : 0
    this.#lift()
    this.items = items
    this.at = this.#pos = Math.max(0, at)
    if (strip.length) {
      // the last one showing on the side the new set comes from
      const last = Math.max(...strip.map(({ d }) => d * way))
      const before = this.#before(way)
      const far = last + Math.max(1, Math.round(QUARTER - last))
      const from = others.indexOf(items[this.at])
      for (let d = last + 1; d < far - before - 0.5; d++) {
        const n = from - Math.round(far - d) * way
        const other =
          others[((n % others.length) + others.length) % others.length]
        const copy = this.#copy(other)
        copy.removeAttribute('aria-current')
        strip.push({ copy, d: d * way })
      }
      this.#roll = {
        way,
        left: far,
        speed,
        far,
        pos: this.#pos,
        edge: this.at - before * way,
        strip,
      }
    }
    this.#draw()
    this.#run()
  }

  /** Roll the set on, as if it had just been fitted. */
  arrive() {
    this.#lift()
    if (calm.matches || this.on.closed()) return this.#draw()
    this.#roll = {
      way: 1,
      left: ROLL,
      speed: 0,
      far: ROLL,
      pos: this.#pos,
      edge: this.at - this.#before(1),
      strip: [],
    }
    this.#draw()
    this.#run()
  }

  /** Stop everything, and take the copies off. */
  #lift() {
    for (const { copy } of this.#roll?.strip ?? []) copy.remove()
    this.#roll = this.#hand = this.#grab = this.#touch = null
    this.#aim = -1
    this.#speed = 0
  }

  /** How many items come on ahead of the middle one. */
  #before(way: number) {
    return Math.min(
      this.#reach,
      way > 0 ? this.at : Math.max(0, this.items.length - 1 - this.at),
    )
  }

  #copy(item: HTMLElement) {
    const copy = item.cloneNode(true) as HTMLElement
    copy.ariaHidden = 'true'
    copy.tabIndex = -1
    copy.inert = true
    copy.dataset.copy = ''
    copy.style.visibility = ''
    if (this.#fitted.has(item)) this.#fitted.add(copy) // the size came along
    this.el.append(copy)
    return copy
  }

  /** Everything in sight, and how far from the middle it is. */
  #showing() {
    const top = this.#pos + this.#rolled()
    const items = this.#seen.map((item) => ({
      item,
      d: this.items.indexOf(item) - top,
    }))
    const strip = (this.#roll?.strip ?? []).map(({ copy, d }) => ({
      item: copy,
      d: this.#gone(d),
    }))
    return [...items, ...strip].filter(
      ({ d }) => Math.abs(d) < this.#reach + FADE,
    )
  }

  /** Where something that started `d` from the middle has rolled to. */
  #gone(d: number) {
    const roll = this.#roll!
    return d - roll.way * (roll.far - roll.left) - (this.#pos - roll.pos)
  }

  #rolled() {
    return this.#roll ? -this.#roll.way * this.#roll.left : 0
  }

  // ---- drawing ----

  /** Where an item `d` steps from the middle goes: how far down and back. */
  #curve(d: number) {
    const radius = this.#row / STEP
    const z = (Math.cos(d * STEP) - 1) * radius
    return { z, y: (Math.sin(d * STEP) * radius * EYE) / (EYE - z) }
  }

  /** How far from the middle the outer edge of an item is. */
  #edge(d: number) {
    if (calm.matches) return (d + 0.5) * this.#row
    return this.#curve(d).y + (Math.cos(d * STEP) * this.#row) / 2
  }

  #draw() {
    const top = this.#pos + this.#rolled()
    const sight = this.#reach + FADE
    const roll = this.#roll
    let first = Math.max(0, Math.ceil(top - sight))
    let last = Math.min(this.items.length - 1, Math.floor(top + sight))
    if (roll) {
      // the new set starts where the strip ends
      if (roll.way > 0) first = Math.max(first, roll.edge)
      else last = Math.min(last, roll.edge)
      for (const { copy, d } of roll.strip) {
        const now = this.#gone(d)
        // what is still in sight at the end melts away as the drum slows down
        const stays = Math.abs(roll.far - d * roll.way) < sight
        this.#place(copy, now, stays ? Math.min(1, roll.left / 5) : 1)
      }
    }
    const seen = this.items.slice(first, Math.max(first, last + 1))
    for (const item of this.#seen)
      if (!seen.includes(item)) item.style.visibility = ''
    this.#seen = seen
    seen.forEach((item, k) => this.#place(item, first + k - top))
  }

  /** Put something `d` items away from the middle of the drum. */
  #place(item: HTMLElement, d: number, light = 1) {
    const far = Math.abs(d)
    const over = Math.max(0, far - this.#reach) / FADE
    item.style.visibility = over < 1 ? 'visible' : ''
    if (over >= 1) return
    if (!this.#fitted.has(item)) this.#fit([item])
    const { y, z } = this.#curve(d)
    const top = this.#middle - this.#row / 2
    item.style.transform = calm.matches
      ? `translateY(${(top + d * this.#row).toFixed(2)}px)`
      : `translateY(${(top + y).toFixed(2)}px) perspective(${EYE}px) translateZ(${z.toFixed(2)}px) rotateX(${(-d * STEP).toFixed(4)}rad)`
    // everything that fits stays readable, and is gone before it is cut off
    item.style.opacity = String(
      (1 - far * 0.035) * (1 - over) * Math.max(0, light),
    )
  }

  /**
   * Shrink long text to fit on one line, down to 13px. Everything is changed first
   * and then read, so the browser only has to lay it out once.
   */
  #fit(items: HTMLElement[]) {
    const range = document.createRange()
    for (const item of items)
      item.style.cssText += ';font-size:;font-weight:700;transform:none'
    const sizes = items.map((item) => {
      const style = getComputedStyle(item)
      range.selectNodeContents(item)
      const left = parseFloat(style.paddingLeft)
      return {
        left,
        room: item.clientWidth - left - parseFloat(style.paddingRight),
        width: range.getBoundingClientRect().width,
        font: parseFloat(style.fontSize),
      }
    })
    items.forEach((item, i) => {
      const { left, room, width, font } = sizes[i]
      item.style.fontWeight = ''
      if (width > room)
        item.style.fontSize = `${Math.max(13, (font * room) / width)}px`
      this.#words.set(item, { left, right: left + Math.min(width, room) })
      this.#fitted.add(item)
    })
  }

  // ---- moving ----

  #run() {
    if (this.#running) return
    this.#running = true
    this.on.start()
    this.#time = 0
    requestAnimationFrame(this.#frame)
  }

  #frame = (now: number) => {
    const ms = this.#time ? Math.min(50, Math.max(0, now - this.#time)) : 16
    this.#time = now
    let busy = false

    if (this.#roll) {
      const r = this.#roll
      const before = Math.floor(r.left)
      ;[r.left, r.speed] = spring(r.left, r.speed, ms, PULL, SLOW, RUSH)
      if (Math.floor(r.left) !== before && r.left > 0) this.on.tick()
      if (Math.abs(r.left) < 0.004 && Math.abs(r.speed) < 0.05) {
        for (const { copy } of r.strip) copy.remove()
        this.#roll = null
      } else {
        busy = true
      }
    }

    if (this.#touch) busy = this.#follow(this.#touch, ms) || busy
    else if (this.#hand) busy = this.#turn(this.#hand, ms, now) || busy
    else if (this.#aim >= 0) {
      const [off, speed] = spring(
        this.#pos - this.#aim,
        this.#speed,
        ms,
        190,
        24,
      )
      this.#pos = this.#aim + off
      this.#speed = speed
      if (Math.abs(off) < 0.003 && Math.abs(speed) < 0.03) {
        this.#pos = this.#aim
        this.#speed = 0
      } else busy = true
    }

    this.#pass()
    this.#draw()
    if (busy) return void requestAnimationFrame(this.#frame)
    this.#running = false
    this.#aim = -1
    this.#hand = this.#touch = null
    this.on.rest()
  }

  #pass() {
    const i = this.clamp(Math.round(this.#pos))
    if (i === this.at) return
    const way = Math.sign(i - this.at)
    this.at = i
    this.on.tick()
    this.on.pass(i, way, this.#aim >= 0)
  }

  /** Follow the hand, or run on after a throw. False once it is home. */
  #turn(hand: { to: number; pushed: number }, ms: number, now: number) {
    const ease = (time: number) => 1 - Math.exp(-ms / time)
    const lately = now - hand.pushed < 90
    if (!this.#grab) {
      hand.to = this.clamp(hand.to + this.#speed * ms)
      this.#speed *= 1 - ease(COAST)
      if (Math.abs(this.#speed) < 0.003) {
        // fall back into the nearest notch, slowly while it is still being pushed
        this.#speed = 0
        hand.to += (Math.round(hand.to) - hand.to) * ease(lately ? 3000 : 80)
      }
    }
    const goal = calm.matches ? Math.round(hand.to) : notch(hand.to)
    this.#pos += (goal - this.#pos) * (calm.matches ? 1 : ease(45))
    const home = Math.round(hand.to)
    if (
      this.#grab ||
      this.#speed ||
      lately ||
      Math.abs(this.#pos - home) > 0.004 ||
      Math.abs(hand.to - home) > 0.05
    )
      return true
    this.#pos = home
    return false
  }

  /** Stay under the finger, run on after a flick, and fall into place. */
  #follow(touch: Touch, ms: number) {
    if (touch.down) {
      this.#pos = calm.matches ? Math.round(this.clamp(touch.pos)) : touch.pos
      return true
    }
    if (touch.time) {
      const left = (touch.pos - this.#pos) * Math.exp(-ms / touch.time)
      this.#pos = touch.pos - left
      touch.speed = (left / touch.time) * 1000
      const over = this.#pos !== this.clamp(this.#pos)
      if (!over && Math.abs(left) > 0.6) return true
      // the last bit, or an end to bounce off
      if (over) touch.speed = Math.max(-BOUNCE, Math.min(BOUNCE, touch.speed))
      touch.pos = this.clamp(Math.round(touch.pos))
      touch.time = 0
      return true
    }
    const [off, speed] = spring(this.#pos - touch.pos, touch.speed, ms, 150, 23)
    this.#pos = touch.pos + off
    touch.speed = speed
    if (Math.abs(off) > 0.003 || Math.abs(speed) > 0.03) return true
    this.#pos = touch.pos
    return false
  }

  /** A finger came down: the wheel stops right there, and is held. */
  #catch(e: PointerEvent) {
    const moving = this.#running && !this.#roll
    this.#trail = [{ y: e.clientY, time: e.timeStamp }]
    if (!moving) return
    this.dragged = true // it only stops the wheel, and opens nothing
    this.#take()
  }

  #take() {
    this.#hand = null
    this.#aim = -1
    this.#speed = 0
    const end = this.clamp(this.#pos)
    this.#touch = {
      pull: end + loosen(this.#pos - end),
      pos: this.#pos,
      down: true,
      speed: 0,
      time: 0,
    }
    this.#run()
  }

  #drag(e: PointerEvent) {
    const last = this.#trail.at(-1)!
    if (!this.dragged) {
      if (Math.abs(last.y - e.clientY) < 4) return
      this.dragged = true
    }
    if (!this.#touch?.down) this.#take()
    const touch = this.#touch!
    touch.pull += (last.y - e.clientY) / this.#row
    const end = this.clamp(touch.pull)
    touch.pos = end + stretch(touch.pull - end)
    this.#trail.push({ y: e.clientY, time: e.timeStamp })
    while (e.timeStamp - this.#trail[0].time > 90) this.#trail.shift()
  }

  #release(e: PointerEvent) {
    const [first] = this.#trail
    const last = this.#trail.at(-1)
    this.#trail = []
    const touch = this.#touch
    if (!touch?.down || !last) return
    touch.down = false
    if (calm.matches) {
      touch.pos = Math.round(this.#pos)
      return
    }
    // a finger that rested before it let go does not throw
    const time = last.time - first.time
    if (time > 0 && e.timeStamp - last.time < 60)
      touch.speed = (((first.y - last.y) / this.#row) * 1000) / time
    const from = touch.pos
    const to = from + (touch.speed * FLING) / 1000
    // it ends on a notch, or runs into an end and bounces
    const goal = to === this.clamp(to) ? Math.round(to) : to
    const run = ((goal - from) / touch.speed) * 1000
    if (from === this.clamp(from) && Math.abs(goal - from) > 0.6 && run > 0) {
      touch.pos = goal
      touch.time = Math.max(FLING * 0.6, Math.min(FLING * 1.6, run))
    } else touch.pos = this.clamp(Math.round(to))
  }

  #hold() {
    this.#touch = null
    if (!this.#hand) {
      this.#aim = -1
      this.#speed = 0
      this.#hand = { to: this.#pos, pushed: performance.now() }
    }
    this.#run()
    return this.#hand
  }

  #listen() {
    this.el.addEventListener(
      'wheel',
      (e) => {
        // leave zooming and sideways swipes alone
        if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return
        e.preventDefault()
        if (this.on.closed()) return
        const unit = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1
        const hand = this.#hold()
        this.#speed = 0
        hand.to = this.clamp(hand.to + (e.deltaY * unit) / PUSH)
        hand.pushed = performance.now()
      },
      { passive: false },
    )

    this.el.addEventListener('pointerdown', (e) => {
      this.dragged = false
      if (!e.isPrimary || e.button !== 0 || this.on.closed()) return
      if (e.pointerType !== 'mouse') return this.#catch(e)
      // a press on a wheel that is running on stops it, and is not a click
      if (this.#hand && this.#speed) {
        this.dragged = true
        this.#speed = 0
      }
      const from = this.#hand?.to ?? this.#pos
      this.#grab = { y: e.clientY, from, speed: 0, time: e.timeStamp }
    })
    // the page around the wheel must not move along with a finger on it
    this.el.addEventListener(
      'touchmove',
      (e) => {
        if (this.dragged && e.cancelable) e.preventDefault()
      },
      { passive: false },
    )
    addEventListener('pointermove', (e) => {
      if (this.#trail.length && e.isPrimary) return this.#drag(e)
      const grab = this.#grab
      if (!grab || !e.isPrimary) return
      if (!this.dragged) {
        if (Math.abs(grab.y - e.clientY) < 5) return
        this.dragged = true
      }
      if (e.pointerType === 'mouse') this.el.classList.add('dragging')
      const hand = this.#hold()
      const to = this.clamp(grab.from + (grab.y - e.clientY) / this.#row / DRAG)
      const ms = Math.max(1, e.timeStamp - grab.time)
      grab.speed = grab.speed * 0.6 + ((to - hand.to) / ms) * 0.4
      grab.time = e.timeStamp
      hand.to = to
    })
    for (const type of ['pointerup', 'pointercancel'] as const)
      addEventListener(type, (e) => {
        if (!e.isPrimary) return
        if (this.#trail.length) {
          this.#release(e)
          // the click that follows a touch can take a moment to come
          setTimeout(() => (this.dragged = this.#trail.length > 1), 80)
          return
        }
        if (!this.#grab) return
        if (this.#hand && this.dragged && e.timeStamp - this.#grab.time < 60)
          this.#speed = this.#grab.speed
        this.#grab = null
        this.el.classList.remove('dragging')
        // the click that follows a drag comes before this runs
        setTimeout(() => (this.dragged = false))
      })
  }
}
