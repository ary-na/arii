/**
 * A wheel you can turn: the things on it sit on a drum, each in its own notch.
 * It is drawn by hand on every frame, so scrolling, dragging, touch, clicks and
 * whole new sets of items all move the same drum. It has no end: after the last
 * item comes the first. Places on it are counted in items and called slots, so
 * with 5 items, slots 1, 6 and -4 are all the second one.
 */

const STEP = (14 * Math.PI) / 180 // the angle between two items
const MOST = 3 // items shown either side of the middle, if they fit
const FADE = 0.6 // how much further one goes before it is gone
const EYE = 900 // how far away the eye is, in pixels

const PUSH = 150 // how far to scroll, in pixels, to turn it by one
const DRAG = 1.25 // how far to drag, in items, to turn it by one
const GRIP = 3.4 // how firmly a notch holds: 1 is a smooth wheel
const COAST = 240 // how long a throw takes to run down, in milliseconds
const ROLL = 4 // the least it rolls to bring on a new set
const HALF = Math.round(Math.PI / STEP) // half way round
const RUSH = 28 // the fastest it goes round, in items a second

const calm = matchMedia('(prefers-reduced-motion: reduce)')

type Events = {
  /** The item in the middle changed. `aimed` when a click or key is behind it. */
  pass(i: number, way: number, aimed: boolean): void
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

/** Hold back anything close to a notch, and hurry through the gap between two. */
function notch(hand: number) {
  const i = Math.round(hand)
  const off = hand - i
  return i + (Math.sign(off) * (2 * Math.abs(off)) ** GRIP) / 2
}

export class Dial {
  at: number // the item in the middle
  dragged = false // so that letting go does not count as a click

  #pos: number // the slot in the middle, with fractions
  #slot: number // the same, without them
  #aim: number | null = null // where a click or key is taking it
  #speed = 0
  #hand: { to: number; pushed: number } | null = null
  #grab: { y: number; from: number; speed: number; time: number } | null = null
  #roll: {
    way: number
    left: number // how far there is still to roll
    speed: number
    far: number
    pos: number // where the new set was put
    first: number // the slots the new set has while it rolls on
    last: number
    strip: { copy: HTMLElement; d: number }[] // what goes by before that
  } | null = null

  #row = 1
  #middle = 0
  #reach = MOST // whole items that fit either side of the middle
  #seen = new Map<HTMLElement, number>() // and how far each is from the middle
  #fitted = new WeakSet<Element>()
  #running = false
  #time = 0

  constructor(
    readonly el: HTMLElement,
    public items: HTMLElement[],
    at: number,
    readonly on: Events,
  ) {
    this.at = this.#pos = this.#slot = Math.max(0, at)
    new ResizeObserver(() => this.measure()).observe(el)
    document.fonts?.ready.then(() => this.measure())
    this.#listen()
  }

  measure() {
    this.#row = this.items[0]?.offsetHeight || this.#row
    this.#middle = this.el.clientHeight / 2
    this.#fitted = new WeakSet()
    // only show what fits whole; the padding is room kept for what is around it
    const style = getComputedStyle(this.el)
    const room =
      this.#middle -
      Math.max(parseFloat(style.paddingTop), parseFloat(style.paddingBottom))
    this.#reach = MOST
    while (this.#reach > 0 && this.#edge(this.#reach) > room) this.#reach--
    this.#draw()
  }

  /** The item it is on, or on its way to. */
  get goal() {
    return this.#aim === null ? this.at : this.wrap(this.#aim)
  }

  /** Which item is in a slot. */
  wrap(slot: number) {
    const n = this.items.length || 1
    return ((slot % n) + n) % n
  }

  /** The shortest way to an item: how many steps up, or down if negative. */
  way(i: number) {
    const steps = this.wrap(i - this.goal)
    return steps > this.items.length / 2 ? steps - this.items.length : steps
  }

  /** Turn to an item. */
  spin(i: number) {
    const slot = (this.#aim ?? this.#slot) + this.way(i)
    this.#hand = this.#grab = null
    this.#aim = slot
    if (calm.matches) this.#pos = slot
    this.#run()
  }

  /**
   * Put a new set on the drum, with item `at` in the middle. The drum goes half
   * way round, with `others` going by, and stops on the new set. `way`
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
    this.at = this.#pos = this.#slot = Math.max(0, at)
    if (strip.length) {
      // the last one showing on the side the new set comes from
      const last = Math.max(...strip.map(({ d }) => d * way))
      const { up, down } = this.#sides()
      const before = way > 0 ? up : down
      const far = last + Math.max(1, Math.round(HALF - last))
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
        ...this.#span(way),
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
      ...this.#span(1),
      strip: [],
    }
    this.#draw()
    this.#run()
  }

  /** Stop everything, and take the copies off. */
  #lift() {
    for (const { copy } of this.#roll?.strip ?? []) copy.remove()
    this.#roll = this.#hand = this.#grab = null
    this.#aim = null
    this.#speed = 0
    this.el.style.filter = ''
  }

  /** How many items show above and below the middle, each of them once. */
  #sides() {
    const others = Math.max(0, this.items.length - 1)
    const up = Math.min(this.#reach, Math.floor(others / 2))
    const down = Math.min(this.#reach, Math.ceil(others / 2))
    return { up, down, all: up + down === others }
  }

  /** The slots a set may fill while it rolls on. */
  #span(way: number) {
    const { up, down, all } = this.#sides()
    return {
      first: way > 0 || all ? this.at - up : -Infinity,
      last: way < 0 || all ? this.at + down : Infinity,
    }
  }

  #copy(item: HTMLElement) {
    const copy = item.cloneNode(true) as HTMLElement
    copy.ariaHidden = 'true'
    copy.tabIndex = -1
    copy.inert = true
    copy.dataset.copy = ''
    copy.style.visibility = ''
    this.el.append(copy)
    return copy
  }

  /** Everything in sight, and how far from the middle it is. */
  #showing() {
    const items = [...this.#seen].map(([item, d]) => ({ item, d }))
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
    const roll = this.#roll
    let { up, down, all } = this.#sides()
    if (roll) {
      up = down = this.#reach
      all = false
      for (const { copy, d } of roll.strip) {
        // what is still in sight at the end melts away as the drum slows down
        const stays = Math.abs(roll.far - d * roll.way) < this.#reach + FADE
        const light = stays ? Math.min(1, Math.max(0, roll.left / 5)) : 1
        this.#place(copy, this.#gone(d), this.#reach, FADE, light)
      }
    }
    // when every item shows, one leaves just as it comes back on the other side
    const fade = all ? 0.5 : FADE
    const seen = new Map<HTMLElement, number>()
    const last = Math.min(top + down + fade, roll?.last ?? Infinity)
    let slot = Math.ceil(Math.max(top - up - fade, roll?.first ?? -Infinity))
    if (this.items.length)
      for (; slot <= last; slot++) {
        const item = this.items[this.wrap(slot)]
        const d = slot - top
        if (seen.has(item)) continue
        seen.set(item, d)
        this.#place(item, d, d < 0 ? up : down, fade)
      }
    for (const item of this.#seen.keys())
      if (!seen.has(item)) item.style.visibility = ''
    this.#seen = seen
  }

  /**
   * Put something `d` items away from the middle of the drum. It shows in full
   * for `reach` items, and is gone `fade` after that.
   */
  #place(item: HTMLElement, d: number, reach: number, fade: number, light = 1) {
    const far = Math.abs(d)
    const over = Math.max(0, far - reach) / fade
    item.style.visibility = over < 1 ? 'visible' : ''
    if (over >= 1) return
    if (!this.#fitted.has(item)) this.#fit(item)
    const { y, z } = this.#curve(d)
    const top = this.#middle - this.#row / 2
    item.style.transform = calm.matches
      ? `translateY(${(top + d * this.#row).toFixed(2)}px)`
      : `translateY(${(top + y).toFixed(2)}px) perspective(${EYE}px) translateZ(${z.toFixed(2)}px) rotateX(${(-d * STEP).toFixed(4)}rad)`
    // everything that fits stays readable, and is gone before it is cut off
    item.style.opacity = String((1 - far * 0.035) * (1 - over) * light)
  }

  /** Shrink long text to fit on one line, down to 13px. */
  #fit(item: HTMLElement) {
    const range = document.createRange()
    item.style.cssText += ';font-size:;font-weight:700;transform:none'
    const style = getComputedStyle(item)
    const room =
      item.clientWidth -
      parseFloat(style.paddingLeft) -
      parseFloat(style.paddingRight)
    range.selectNodeContents(item)
    const width = range.getBoundingClientRect().width
    item.style.fontWeight = ''
    if (width > room)
      item.style.fontSize = `${Math.max(13, (parseFloat(style.fontSize) * room) / width)}px`
    this.#fitted.add(item)
  }

  // ---- moving ----

  #run() {
    if (this.#running) return
    this.#running = true
    this.#time = performance.now()
    requestAnimationFrame(this.#frame)
  }

  #frame = (now: number) => {
    const ms = Math.min(50, Math.max(0, now - this.#time))
    this.#time = now
    let busy = false

    if (this.#roll) {
      const r = this.#roll
      const before = Math.floor(r.left)
      ;[r.left, r.speed] = spring(r.left, r.speed, ms, 62, 14, RUSH)
      if (Math.floor(r.left) !== before && r.left > 0) this.on.tick()
      if (Math.abs(r.left) < 0.004 && Math.abs(r.speed) < 0.05) {
        for (const { copy } of r.strip) copy.remove()
        this.#roll = null
        this.el.style.filter = ''
      } else {
        // a little blur while it rushes past
        const blur = Math.max(0, -r.speed / RUSH - 0.4)
        this.el.style.filter = blur ? `blur(${blur.toFixed(2)}px)` : ''
        busy = true
      }
    }

    if (this.#hand) busy = this.#turn(this.#hand, ms, now) || busy
    else if (this.#aim !== null) {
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
    this.#aim = null
    this.#hand = null
    this.on.rest()
  }

  #pass() {
    const slot = Math.round(this.#pos)
    if (slot === this.#slot) return
    const way = Math.sign(slot - this.#slot)
    this.#slot = slot
    if (this.wrap(slot) === this.at) return
    this.at = this.wrap(slot)
    this.on.tick()
    this.on.pass(this.at, way, this.#aim !== null)
  }

  /** Follow the hand, or run on after a throw. False once it is home. */
  #turn(hand: { to: number; pushed: number }, ms: number, now: number) {
    const ease = (time: number) => 1 - Math.exp(-ms / time)
    const lately = now - hand.pushed < 90
    if (!this.#grab) {
      hand.to += this.#speed * ms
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

  #hold() {
    if (!this.#hand) {
      this.#aim = null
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
        hand.to += (e.deltaY * unit) / PUSH
        hand.pushed = performance.now()
      },
      { passive: false },
    )

    this.el.addEventListener('pointerdown', (e) => {
      this.dragged = false
      if (!e.isPrimary || e.button !== 0 || this.on.closed()) return
      // a press on a wheel that is running on stops it, and is not a click
      if (this.#hand && this.#speed) {
        this.dragged = true
        this.#speed = 0
      }
      const from = this.#hand?.to ?? this.#pos
      this.#grab = { y: e.clientY, from, speed: 0, time: e.timeStamp }
    })
    addEventListener('pointermove', (e) => {
      const grab = this.#grab
      if (!grab || !e.isPrimary) return
      if (!this.dragged) {
        if (Math.abs(grab.y - e.clientY) < 5) return
        this.dragged = true
      }
      if (e.pointerType === 'mouse') this.el.classList.add('dragging')
      const hand = this.#hold()
      const to = grab.from + (grab.y - e.clientY) / this.#row / DRAG
      const ms = Math.max(1, e.timeStamp - grab.time)
      grab.speed = grab.speed * 0.6 + ((to - hand.to) / ms) * 0.4
      grab.time = e.timeStamp
      hand.to = to
    })
    for (const type of ['pointerup', 'pointercancel'] as const)
      addEventListener(type, (e) => {
        if (!this.#grab || !e.isPrimary) return
        if (this.#hand && this.dragged && e.timeStamp - this.#grab.time < 60)
          this.#speed = this.#grab.speed
        this.#grab = null
        this.el.classList.remove('dragging')
        // the click that follows a drag comes before this runs
        setTimeout(() => (this.dragged = false))
      })
  }
}
