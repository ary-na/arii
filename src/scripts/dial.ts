/**
 * A wheel you can turn: the things on it sit on a drum, each in its own notch.
 * It is drawn by hand on every frame, so scrolling, dragging, touch, clicks and
 * whole new sets of items all move the same drum. Positions are counted in items.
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

/** One step of a spring that pulls `x` to 0. */
function spring(x: number, v: number, ms: number, pull: number, drag: number) {
  for (let left = ms / 1000; left > 0; left -= 0.004) {
    const dt = Math.min(0.004, left)
    v += (-pull * x - drag * v) * dt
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

  #pos: number // what is in the middle, with fractions
  #aim = -1 // where a click or key is taking it
  #speed = 0
  #hand: { to: number; pushed: number } | null = null
  #grab: { y: number; from: number; speed: number; time: number } | null = null
  #roll: {
    way: number
    left: number // how far there is still to roll
    speed: number
    from: number // where the old set was
    far: number
    after: number // old items that lead the way to the new set
    before: number // and new items in front of its middle
    old: HTMLElement[]
  } | null = null

  #row = 1
  #middle = 0
  #reach = MOST // whole items that fit either side of the middle
  #seen: HTMLElement[] = []
  #fitted = new WeakSet<Element>()
  #running = false
  #time = 0

  constructor(
    readonly el: HTMLElement,
    public items: HTMLElement[],
    at: number,
    readonly on: Events,
  ) {
    this.at = this.#pos = Math.max(0, at)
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
    return this.#aim < 0 ? this.at : this.#aim
  }

  clamp(i: number) {
    return Math.max(0, Math.min(this.items.length - 1, i))
  }

  /** Turn to an item. */
  spin(i: number) {
    this.#hand = this.#grab = null
    this.#aim = i
    if (calm.matches) this.#pos = i
    this.#run()
  }

  /**
   * Put a new set on the drum, with item `at` in the middle. The old set rolls
   * off one side as the new one rolls on behind it. `way` is 1 for up, -1 for
   * down, 0 for no roll.
   */
  set(items: HTMLElement[], at: number, way: number) {
    const from = this.#pos + this.#rolled()
    const old = this.#roll?.old ?? []
    const speed = this.#roll?.way === way ? this.#roll.speed : 0
    this.#hand = this.#grab = null
    this.#aim = -1
    this.#speed = 0

    let rolling = null
    if (way && !calm.matches && !this.on.closed()) {
      // the old set is drawn with copies, as the same title can be in both
      const copies = this.#seen.map((item) => {
        const copy = item.cloneNode(true) as HTMLElement
        copy.dataset.slot = String(this.items.indexOf(item))
        copy.ariaHidden = 'true'
        copy.tabIndex = -1
        copy.inert = true
        this.el.append(copy)
        return copy
      })
      // the sets follow each other closely, like one long strip
      const after = copies.filter(
        (copy) => (Number(copy.dataset.slot) - from) * way > 0.01,
      ).length
      const to = Math.max(0, at)
      const before = Math.min(this.#reach, way > 0 ? to : items.length - 1 - to)
      const far = Math.max(ROLL, after + before + 1)
      rolling = {
        way,
        left: far,
        speed: speed || -10,
        from,
        far,
        after,
        before,
        old: copies,
      }
    }
    for (const copy of old) copy.remove()
    this.#roll = rolling
    this.items = items
    this.at = this.#pos = Math.max(0, at)
    this.#draw()
    this.#run()
  }

  /** Roll the set on, as if it had just been fitted. */
  arrive() {
    this.set(this.items, this.at, 1)
    for (const copy of this.#roll?.old ?? []) copy.remove()
    if (this.#roll) this.#roll.old = []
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
      // each set keeps to its own side of the join between them
      if (roll.way > 0) first = Math.max(first, this.at - roll.before)
      else last = Math.min(last, this.at + roll.before)
      const gone = roll.from + roll.way * (roll.far - roll.left)
      for (const copy of roll.old)
        this.#place(copy, Number(copy.dataset.slot) - gone)
    }
    const seen = this.items.slice(first, Math.max(first, last + 1))
    for (const item of this.#seen)
      if (!seen.includes(item)) item.style.visibility = ''
    this.#seen = seen
    seen.forEach((item, k) => {
      if (!this.#fitted.has(item)) this.#fit(item)
      this.#place(item, first + k - top)
    })
  }

  /** Put something `d` items away from the middle of the drum. */
  #place(item: HTMLElement, d: number) {
    const far = Math.abs(d)
    const over = Math.max(0, far - this.#reach) / FADE
    item.style.visibility = over < 1 ? 'visible' : ''
    if (over >= 1) return
    const { y, z } = this.#curve(d)
    const top = this.#middle - this.#row / 2
    item.style.transform = calm.matches
      ? `translateY(${(top + d * this.#row).toFixed(2)}px)`
      : `translateY(${(top + y).toFixed(2)}px) perspective(${EYE}px) translateZ(${z.toFixed(2)}px) rotateX(${(-d * STEP).toFixed(4)}rad)`
    // everything that fits stays readable, and is gone before it is cut off
    item.style.opacity = String((1 - far * 0.035) * (1 - over))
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
      ;[r.left, r.speed] = spring(r.left, r.speed, ms, 75, 14.5)
      if (Math.floor(r.left) !== before && r.left > 0) this.on.tick()
      if (Math.abs(r.left) < 0.004 && Math.abs(r.speed) < 0.05) {
        for (const copy of r.old) copy.remove()
        this.#roll = null
      } else busy = true
    }

    if (this.#hand) busy = this.#turn(this.#hand, ms, now) || busy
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
    this.#hand = null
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

  #hold() {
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
      const to = this.clamp(grab.from + (grab.y - e.clientY) / this.#row / DRAG)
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
