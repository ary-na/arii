/**
 * The wheel of titles. Every title is a normal link to a normal page; this
 * script curves the list, opens whichever title lands on the band, and swaps
 * posts in place so the wheel keeps spinning. Without it the links still work.
 */

export {}

type Page = { title: string; label: string; html: string }

const $ = <T extends Element>(selector: string) =>
  document.querySelector<T>(selector)!

const split = $<HTMLElement>('.split')
const list = $<HTMLElement>('#list')
const wheel = $<HTMLElement>('#wheel')
const stage = $<HTMLElement>('#stage')
const status = $<HTMLElement>('#status')
const about = $<HTMLAnchorElement>('.about')
const links = [...wheel.querySelectorAll<HTMLAnchorElement>('a')]
const hrefs = links.map((a) => a.getAttribute('href')!)
const calm = matchMedia('(prefers-reduced-motion: reduce)')

const STEP = (21 * Math.PI) / 180 // the angle between two titles
const rowHeight = () => links[0]?.parentElement!.offsetHeight || 1
const clamp = (i: number) => Math.max(0, Math.min(links.length - 1, i))
const nearest = () => clamp(Math.round(wheel.scrollTop / rowHeight()))

/** The page on the right, and the title the wheel rests on. They differ on /about/. */
let open = split.dataset.href!
let at = clamp(links.findIndex((a) => a.hasAttribute('aria-current')))

// ---- drawing ----

/** Bend the flat, scrolling list around a cylinder. */
function bend() {
  const h = rowHeight()
  const radius = h / STEP
  const top = wheel.scrollTop / h
  links.forEach((a, i) => {
    const d = i - top
    const angle = d * STEP
    const seen = Math.abs(angle) < 1.5
    a.style.visibility = seen ? '' : 'hidden'
    if (!seen) return
    const y = Math.sin(angle) * radius - d * h
    const z = (Math.cos(angle) - 1) * radius
    a.style.transform = calm.matches
      ? ''
      : `translateY(${y.toFixed(2)}px) translateZ(${z.toFixed(2)}px) rotateX(${(-angle).toFixed(4)}rad)`
    // titles stay readable for two steps either side, then fade as they turn away
    const far = Math.abs(d)
    a.style.opacity = String(
      far <= 2 ? 1 - far * 0.05 : Math.max(0.12, 0.9 - (far - 2) * 0.5),
    )
  })
}

/** Shrink long titles to fit the band on one line, down to 14px. */
function fit() {
  const range = document.createRange()
  for (const a of links) {
    const was = a.style.transform
    a.style.cssText += ';font-size:;font-weight:700;transform:none'
    const style = getComputedStyle(a)
    const room = a.clientWidth - parseFloat(style.paddingLeft) * 2
    range.selectNodeContents(a)
    const width = range.getBoundingClientRect().width
    a.style.fontWeight = ''
    a.style.transform = was
    if (width > room)
      a.style.fontSize = `${Math.max(14, (parseFloat(style.fontSize) * room) / width)}px`
  }
}

// ---- pages ----

const pages = new Map<string, Page | Promise<Page>>()

const read = (root: Document): Page => {
  const page = root.querySelector('.page')!
  return {
    title: root.title,
    label: page.getAttribute('aria-label') ?? '',
    html: page.innerHTML,
  }
}

function load(href: string) {
  const known = pages.get(href)
  if (known) return known
  const coming = fetch(href)
    .then((r) => (r.ok ? r.text() : Promise.reject(new Error(r.statusText))))
    .then((html) => {
      const page = read(new DOMParser().parseFromString(html, 'text/html'))
      pages.set(href, page)
      return page
    })
  coming.catch(() => pages.delete(href))
  pages.set(href, coming)
  return coming
}

/** Fetch the titles close to this one, so they are ready when they reach the band. */
const warm = (i: number) => {
  for (const k of [i + 1, i - 1, i + 2, i - 2]) {
    if (hrefs[k]) Promise.resolve(load(hrefs[k])).catch(() => {})
  }
}

function render(page: Page, down: boolean, focus: boolean) {
  const el = document.createElement('div')
  el.className = 'page'
  el.tabIndex = 0
  el.setAttribute('role', 'region')
  el.setAttribute('aria-label', page.label)
  el.innerHTML = page.html
  watch(el)
  stage.replaceChildren(el)
  split.classList.remove('reading')
  document.title = page.title
  if (focus) el.focus({ preventScroll: true })
  if (!calm.matches) {
    el.firstElementChild?.animate(
      [
        { opacity: 0, transform: `translateY(${down ? 26 : -26}px)` },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 240, easing: 'cubic-bezier(.2,.7,.3,1)' },
    )
  }
}

/** On narrow screens the wheel closes to one title once you start reading. */
function watch(el: HTMLElement) {
  el.addEventListener(
    'scroll',
    () => {
      const reading = split.classList.contains('reading')
      split.classList.toggle('reading', el.scrollTop > (reading ? 0 : 24))
      // the top bar has no room for the find box once the wheel is closed
      if (!reading && finder.offsetWidth === 0) box.blur()
    },
    { passive: true },
  )
}

function mark() {
  links.forEach((a, i) =>
    hrefs[i] === open || (open === '/' && i === 0)
      ? a.setAttribute('aria-current', 'page')
      : a.removeAttribute('aria-current'),
  )
  open === '/about/'
    ? about.setAttribute('aria-current', 'page')
    : about.removeAttribute('aria-current')
  const year = links[at]?.parentElement!.dataset.year
  list
    .querySelectorAll<HTMLElement>('.years button')
    .forEach((b) =>
      b.dataset.year === year
        ? b.setAttribute('aria-current', 'true')
        : b.removeAttribute('aria-current'),
    )
}

/** Put a page on the right. Quick spins skip pages that have not arrived yet. */
async function show(href: string, { down = true, focus = false } = {}) {
  if (href === open) return
  open = href
  mark()
  const page = load(href)
  try {
    const ready = page instanceof Promise ? await page : page
    if (open === href) render(ready, down, focus)
  } catch {
    if (open === href) location.assign(href)
  }
}

// ---- moving ----

let aim = -1 // the title a click or key is spinning towards
let hold = false // true while the wheel is being resized
let resting = 0

function pass(i: number) {
  if (i === at) return
  const down = i > at
  at = i
  tick()
  if (aim < 0) show(hrefs[i], { down })
  else mark()
}

function settle() {
  aim = -1
  wheel.style.scrollSnapType = ''
  if (hrefs.includes(open) && hrefs[at] !== open) show(hrefs[at])
  if (history.state?.href !== open)
    history.replaceState({ href: open }, '', open)
  status.textContent = links[at]?.textContent?.trim() ?? ''
  warm(at)
}

wheel.addEventListener(
  'scroll',
  () => {
    bend()
    if (hold) return
    pass(nearest())
    clearTimeout(resting)
    if (!drag) resting = window.setTimeout(settle, 140)
  },
  { passive: true },
)
for (const type of ['wheel', 'touchstart'])
  wheel.addEventListener(type, () => (aim = -1), { passive: true })

function spin(i: number) {
  const top = i * rowHeight()
  if (Math.abs(wheel.scrollTop - top) < 1) return settle()
  aim = i
  wheel.scrollTo({ top, behavior: calm.matches ? 'auto' : 'smooth' })
}

/** Open an address and bring the wheel round to it. */
function go(href: string, { push = true, focus = false } = {}) {
  const i = href === '/' ? 0 : hrefs.indexOf(href)
  if (i < 0 && href !== '/about/') return false
  if (push && href !== open) history.pushState({ href }, '', href)
  show(href, { down: i >= at, focus })
  if (i >= 0) spin(i)
  return true
}

document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="/"]')
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  if (dragged) return e.preventDefault()
  const href = a.getAttribute('href')!
  if (a.hasAttribute('aria-current')) {
    // the open title: back to the top, which also opens a closed wheel
    e.preventDefault()
    stage.firstElementChild!.scrollTo({
      top: 0,
      behavior: calm.matches ? 'auto' : 'smooth',
    })
  } else if (go(href, { focus: stage.contains(a) })) e.preventDefault()
})

addEventListener('popstate', (e) =>
  go(e.state?.href ?? location.pathname, { push: false }),
)

addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  const target = e.target as Element
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
  if (step && !stage.contains(target) && links.length) {
    e.preventDefault()
    const i = clamp((aim < 0 ? at : aim) + step)
    if (wheel.contains(document.activeElement))
      links[i].focus({ preventScroll: true })
    go(hrefs[i], { push: false })
  } else if (/^[\p{L}\p{N}]$/u.test(e.key) && wheel.contains(target)) {
    // typing while on the wheel starts a search with that letter
    openFind()
  }
})

// dragging with a mouse; touch and trackpads scroll the wheel natively
let drag: { y: number; top: number; speed: number; time: number } | null = null
let dragged = false

wheel.addEventListener('pointerdown', (e) => {
  dragged = false
  if (e.pointerType !== 'mouse' || e.button !== 0) return
  drag = { y: e.clientY, top: wheel.scrollTop, speed: 0, time: e.timeStamp }
})
addEventListener('pointermove', (e) => {
  if (!drag) return
  const top = drag.top + drag.y - e.clientY
  if (!dragged) {
    if (Math.abs(drag.y - e.clientY) < 5) return
    dragged = true
    aim = -1
    wheel.classList.add('dragging')
    wheel.style.scrollSnapType = 'none'
  }
  const passed = Math.max(1, e.timeStamp - drag.time)
  drag.speed = drag.speed * 0.6 + ((top - wheel.scrollTop) / passed) * 0.4
  drag.time = e.timeStamp
  wheel.scrollTop = top
})
for (const type of ['pointerup', 'pointercancel'] as const)
  addEventListener(type, (e) => {
    if (!drag) return
    const throwTo = e.timeStamp - drag.time < 60 ? drag.speed * 220 : 0
    drag = null
    if (!dragged) return
    wheel.classList.remove('dragging')
    const i = clamp(Math.round((wheel.scrollTop + throwTo) / rowHeight()))
    wheel.scrollTo({
      top: i * rowHeight(),
      behavior: calm.matches ? 'auto' : 'smooth',
    })
    clearTimeout(resting)
    resting = window.setTimeout(settle, 140)
    // the click that follows a drag comes before this runs
    setTimeout(() => (dragged = false))
  })

// ---- years and find ----

list.querySelectorAll<HTMLElement>('.years button').forEach((b) =>
  b.addEventListener('click', () => {
    const i = links.findIndex(
      (a) => a.parentElement!.dataset.year === b.dataset.year,
    )
    if (i >= 0) go(hrefs[i])
  }),
)

const find = $<HTMLFormElement>('#find')
const box = find.querySelector('input')!
const finder = $<HTMLButtonElement>('#find-open')

const finding = () => finder.getAttribute('aria-expanded') === 'true'
let bubble: Animation[] = []

/**
 * The magnifying glass shrinks to a dot, the dot moves to where the box goes,
 * and opens into it. Closing plays the same thing backwards, from wherever it is.
 */
function grow(out: boolean) {
  const icon = finder.getBoundingClientRect()
  // on narrow screens the icon is gone while reading, so there is nothing to shrink into
  if (calm.matches || !icon.width) {
    find.hidden = !out
    bubble.forEach((a) => a.cancel())
    bubble = []
    return
  }
  if (bubble.length || !out) {
    for (const a of bubble) {
      a.playbackRate = out ? 1 : -1.7
      a.play()
    }
    return
  }

  const side = find.getBoundingClientRect()
  const round = side.height / 2
  const middle = icon.left + icon.width / 2 - side.left
  const left = middle - round
  const rise = icon.top + icon.height / 2 - side.top - round
  /** The part of the box that shows: a circle around the icon's column. */
  const circle = (r: number) =>
    `inset(${round - r}px ${side.width - middle - r}px ${round - r}px ${middle - r}px round ${round}px)`

  const ROSE = 0.42 // the dot has arrived
  const RIPE = 0.58 // the dot is a full circle
  const glide = 'cubic-bezier(.5,0,.2,1)'
  const swell = 'cubic-bezier(.5,0,.8,.6)'
  const stretch = 'cubic-bezier(.2,.7,.2,1)'
  const play = (el: Element, frames: Keyframe[]) =>
    el.animate(frames, { duration: 640, fill: 'both' })

  bubble = [
    play(find, [
      { transform: `translateY(${rise}px)` },
      { transform: `translateY(${rise}px)`, offset: 0.12, easing: glide },
      { transform: 'none', offset: ROSE },
      { transform: 'none' },
    ]),
    play(find, [
      { clipPath: circle(0), easing: 'ease-out' },
      { clipPath: circle(5), offset: 0.14 },
      { clipPath: circle(5), offset: ROSE - 0.04, easing: swell },
      { clipPath: circle(round), offset: RIPE, easing: stretch },
      { clipPath: `inset(0px 0px 0px 0px round ${round}px)` },
    ]),
    // the dot has the colour of the icon until it opens
    play(find, [
      { backgroundColor: 'var(--soft)' },
      { backgroundColor: 'var(--soft)', offset: ROSE - 0.04 },
      { backgroundColor: 'var(--box)', offset: RIPE },
      { backgroundColor: 'var(--box)' },
    ]),
    play(find, [
      { boxShadow: 'inset 0 0 0 1.5px transparent' },
      { boxShadow: 'inset 0 0 0 1.5px transparent', offset: 0.8 },
      { boxShadow: 'inset 0 0 0 1.5px var(--soft)' },
    ]),
    play(finder.querySelector('.glass')!, [
      { opacity: 1, transform: 'none', easing: 'ease-in' },
      { opacity: 0, transform: 'scale(.3)', offset: 0.14 },
      { opacity: 0, transform: 'scale(.3)' },
    ]),
    play(find.querySelector('.glass')!, [
      { opacity: 0, transform: `translateX(${left}px) scale(.3)` },
      {
        opacity: 0,
        transform: `translateX(${left}px) scale(.3)`,
        offset: ROSE,
      },
      {
        opacity: 1,
        transform: `translateX(${left}px)`,
        offset: RIPE,
        easing: stretch,
      },
      { opacity: 1, transform: 'none' },
    ]),
    // the text rides along with the left edge
    play(box, [
      { transform: `translateX(${left}px)` },
      { transform: `translateX(${left}px)`, offset: RIPE, easing: stretch },
      { transform: 'none' },
    ]),
    play(box, [
      { opacity: 0 },
      { opacity: 0, offset: 0.66 },
      { opacity: 1, offset: 0.9 },
      { opacity: 1 },
    ]),
  ]
  bubble[0].onfinish = () => {
    if (finding()) return
    find.hidden = true
    bubble.forEach((a) => a.cancel())
    bubble = []
  }
}

function openFind() {
  find.hidden = false
  finder.setAttribute('aria-expanded', 'true')
  box.value = ''
  delete find.dataset.miss
  box.focus()
  grow(true)
}
function closeFind() {
  if (!finding()) return
  finder.setAttribute('aria-expanded', 'false')
  grow(false)
}
finder.setAttribute('aria-expanded', 'false')
// keep focus where it is on press, or leaving the box would close it first
finder.addEventListener('pointerdown', (e) => e.preventDefault())
finder.addEventListener('click', () => {
  if (!finding()) return openFind()
  box.blur()
})
box.addEventListener('blur', closeFind)
box.addEventListener('input', () => {
  const text = box.value.trim().toLowerCase()
  if (!text) return void delete find.dataset.miss
  const titles = links.map((a) => ` ${a.textContent!.trim().toLowerCase()}`)
  // the start of a word first, then anywhere
  let i = titles.findIndex((t) => t.includes(` ${text}`))
  if (i < 0) i = titles.findIndex((t) => t.includes(text))
  if (i < 0) {
    find.dataset.miss = ''
    status.textContent = 'no title matches'
  } else {
    delete find.dataset.miss
    go(hrefs[i], { push: false })
  }
})
box.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') finder.focus()
})
find.addEventListener('submit', (e) => {
  e.preventDefault()
  ;(stage.firstElementChild as HTMLElement).focus({ preventScroll: true })
})

// ---- an optional tick as titles pass, off until asked for ----

const ticker = $<HTMLButtonElement>('#tick')
let sound = false
let audio: AudioContext | undefined
try {
  sound = localStorage.getItem('arii-tick') === 'on'
} catch {}

function tick() {
  if (!sound) return
  audio ??= new AudioContext()
  if (audio.state === 'suspended') audio.resume().catch(() => {})
  const now = audio.currentTime
  const osc = audio.createOscillator()
  const gain = audio.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(2100, now)
  osc.frequency.exponentialRampToValueAtTime(900, now + 0.014)
  gain.gain.setValueAtTime(0.11, now)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.018)
  osc.connect(gain).connect(audio.destination)
  osc.start(now)
  osc.stop(now + 0.02)
}
const showSound = () => {
  ticker.setAttribute('aria-pressed', String(sound))
  ticker.title = sound
    ? 'wheel sound is on, click to mute'
    : 'wheel is muted, click for sound'
}
showSound()
ticker.addEventListener('click', () => {
  sound = !sound
  try {
    localStorage.setItem('arii-tick', sound ? 'on' : 'off')
  } catch {}
  showSound()
  tick()
})

// ---- start ----

pages.set(open, read(document))
watch(stage.querySelector<HTMLElement>('.page')!)
history.replaceState({ href: open }, '')
new ResizeObserver(() => {
  hold = true
  fit()
  wheel.scrollTop = at * rowHeight()
  bend()
  requestAnimationFrame(() => requestAnimationFrame(() => (hold = false)))
}).observe(wheel)
document.fonts?.ready.then(fit)
mark()
warm(at)
