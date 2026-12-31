/**
 * Two wheels: categories on the left, titles on the right. Every title is a
 * normal link to a normal page; this script puts them on wheels, opens whichever
 * title stops in the middle, and swaps posts in place so the wheels keep
 * spinning. Without it the links still work.
 */

import { Dial, rollOn } from './dial'
import { lost } from './lost'
import { pull } from './pull'
import { Underline } from './underline'

type Page = { title: string; label: string; html: string }

const $ = <T extends Element>(selector: string) =>
  document.querySelector<T>(selector)!

const split = $<HTMLElement>('.split')
const stage = $<HTMLElement>('#stage')
const status = $<HTMLElement>('#status')
const about = $<HTMLAnchorElement>('.about')
const calm = matchMedia('(prefers-reduced-motion: reduce)')
const hrefOf = (a: Element) => a.getAttribute('href')!

/**
 * The order things sit in on a wheel: the first one in the middle, and the rest
 * going out from it, below and above in turn.
 */
function arrange<T>(items: T[]) {
  const above = items.filter((_, i) => i && i % 2 === 0).reverse()
  const below = items.filter((_, i) => i % 2)
  return [...above, ...items.slice(0, 1), ...below]
}
/** Where the first one ends up. */
const middle = (items: unknown[]) =>
  Math.max(0, Math.ceil(items.length / 2) - 1)

/** Every title, newest first. The wheel may only have one category on it. */
const all = [...document.querySelectorAll<HTMLAnchorElement>('#wheel a')]
const names = arrange([
  ...document.querySelectorAll<HTMLButtonElement>('#topics button'),
])
const everything = middle(names) // the category with all the titles
const inTopic = (i: number) => {
  const topic = names[i]?.dataset.topic
  return arrange(topic ? all.filter((a) => a.dataset.topic === topic) : all)
}

/** The page on the right. */
let open = split.dataset.href!

/** The post that is open. The home page is the newest one. */
const post = () => (open === '/' && all[0] ? hrefOf(all[0]) : open)
const place = (href: string) =>
  titles.items.findIndex((a) => hrefOf(a) === href)

// on narrow screens the wheels close to one title while reading
const closed = () =>
  split.classList.contains('reading') && finder.offsetWidth === 0

/** The place of a post in a set, or of the newest one if it is not there. */
function whereIs(href: string, items: Element[]) {
  const i = items.findIndex((a) => hrefOf(a) === href)
  return i < 0 ? middle(items) : i
}

// ---- the two wheels ----

let heading = 1 // which way the titles last went: 1 for up, -1 for down
const start = inTopic(everything)
const titles = new Dial(
  $<HTMLElement>('#wheel'),
  start,
  whereIs(post(), start),
  {
    pass(i, way, aimed) {
      heading = way
      if (aimed) return
      show(hrefOf(titles.items[i]))
      warm(i)
    },
    start: () => line.wake(),
    rest: settle,
    tick: () => tick(),
    closed,
  },
  2, // so five at most
)

// up to five show here too, and three to a side keeps the last one in sight
const topics = new Dial(
  $<HTMLElement>('#topics'),
  names,
  everything,
  {
    pass(i, way, aimed) {
      if (!aimed) pick(i, way)
    },
    start: () => line.wake(),
    rest: settle,
    tick: () => tick(),
    closed,
  },
  names.length > 5 ? 2 : 3,
)

const line = new Underline(
  $<HTMLElement>('.underline'),
  () => [topics.words, titles.words],
  () => titles.turning || topics.turning,
)

/** Roll the titles of a category onto the right wheel, and open its newest post. */
function pick(i: number, way: number) {
  const items = inTopic(i)
  titles.set(items, whereIs(post(), items), way, all)
  heading = way
  const newest = titles.items[titles.at]
  if (newest && place(post()) < 0) show(hrefOf(newest))
  mark(i)
  relink(stage)
}

/** Turn both wheels to a category that was clicked or needed. */
function choose(i: number) {
  if (i === topics.goal) return
  pick(i, Math.sign(i - topics.goal))
  topics.spin(i)
}

/** A wheel stopped: catch up on what was skipped on the way. */
function settle() {
  const here = titles.items[titles.at]
  if (here && place(post()) >= 0 && hrefOf(here) !== post()) show(hrefOf(here))
  if (history.state?.href !== open)
    history.replaceState({ href: open }, '', open)
  const name = here?.textContent?.trim() ?? ''
  if (status.textContent !== name) status.textContent = name
  warm(titles.at)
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

/** Fetch the titles close to this one, so they are ready when they reach the middle. */
const warm = (i: number) => {
  for (const k of [i + 1, i - 1, i + 2, i - 2]) {
    const a = titles.items[k]
    if (a) Promise.resolve(load(hrefOf(a))).catch(() => {})
  }
}

/** Point "next post" at the next title on the wheel, going out from the middle. */
function relink(el: Element) {
  const a = el.querySelector<HTMLAnchorElement>('.next')
  if (!a) return
  const here = place(post())
  const next = titles.items[here + (here < middle(titles.items) ? -1 : 1)]
  a.hidden = !next
  if (!next) return
  a.setAttribute('href', hrefOf(next))
  a.lastChild!.textContent = next.textContent!.trim()
}

function render(page: Page, focus: boolean) {
  shown = performance.now()
  focus ||= stage.contains(document.activeElement)
  const el = document.createElement('div')
  el.className = 'page'
  el.tabIndex = 0
  el.setAttribute('role', 'region')
  el.setAttribute('aria-label', page.label)
  el.innerHTML = page.html
  relink(el)
  watch(el)
  const [old, ...older] = stage.querySelectorAll<HTMLElement>('.page')
  for (const page of older) page.remove()
  stage.prepend(el)
  unfold()
  document.title = page.title
  if (focus) el.focus({ preventScroll: true })
  if (calm.matches) old?.remove()
  else roll(el, old)
}

/** What is simply there when a post opens, while the words in between roll in. */
const STILL = 'time, h1, .next'

/**
 * The page turns like the wheel did, and the same way: the old one rolls off, and
 * the parts of the new body roll on after each other, from the top down.
 */
let rolled = 0

function roll(el: HTMLElement, old?: HTMLElement) {
  // the faster the titles go by, the quicker and smaller the roll
  const now = performance.now()
  const size = Math.max(0, Math.min(1, (now - rolled - 80) / 420))
  rolled = now
  if (size < 0.4) old?.remove()
  if (size < 0.2) return // too fast to see it roll
  if (old) {
    old.inert = true
    old.ariaHidden = 'true'
    for (const part of old.querySelectorAll<HTMLElement>(
      `.sheet > :is(${STILL})`,
    ))
      part.style.visibility = 'hidden'
    old.animate(
      { opacity: 0, transform: `translateY(${-50 * heading}px)` },
      { duration: 170, easing: 'ease-in', fill: 'forwards' },
    ).onfinish = () => old.remove()
  }
  const parts = [...el.querySelectorAll(`.sheet > :not(${STILL})`)]
  const end = el.getBoundingClientRect().bottom
  const seen = parts.filter((part) => part.getBoundingClientRect().top < end)
  const { frames, duration } = rollOn(heading, size)
  seen.forEach((part, i) =>
    part.animate(frames, {
      duration,
      delay: size * (90 + i * Math.min(55, 450 / seen.length)),
      fill: 'backwards',
    }),
  )
}

let opening = false // on the way to the top, to open the wheel there

/** Open the wheel again, on narrow screens where reading has closed it. */
function unfold() {
  opening = false
  split.classList.remove('reading')
}

/**
 * On narrow screens the wheel closes to one title once you start reading. It stays
 * that way, also back at the top, until a firm pull or a tap on the title opens it.
 */
function watch(el: HTMLElement) {
  el.addEventListener(
    'scroll',
    () => {
      if (opening && el.scrollTop <= 0) return unfold()
      if (split.classList.contains('reading') || el.scrollTop <= 24) return
      split.classList.add('reading')
      // the top bar has no room for the find box once the wheel is closed
      if (finder.offsetWidth === 0) box.blur()
    },
    { passive: true },
  )
  for (const stop of ['touchstart', 'wheel'])
    el.addEventListener(stop, () => (opening = false), { passive: true })
  pull(el, closed, unfold)
}

let marked: Element[] = []

/** Show which title, category and page are open. */
function mark(topic = topics.goal) {
  for (const el of marked) el.removeAttribute('aria-current')
  marked = [
    all.find((a) => hrefOf(a) === post()),
    names[topic],
    open === '/about/' ? about : undefined,
  ].filter((el) => el !== undefined)
  for (const el of marked) el.setAttribute('aria-current', 'page')
}

const GAP = 65 // the least time between two pages, in milliseconds
let shown = 0
let later: ReturnType<typeof setTimeout> | undefined

/** Put a page on the right. Quick spins skip pages that have not arrived yet. */
async function show(href: string, { focus = false } = {}) {
  if (href === open) return
  open = href
  mark()
  const page = load(href)
  try {
    const ready = page instanceof Promise ? await page : page
    if (open !== href) return
    // one at a time on a fast wheel, so that it never has to wait for a page
    clearTimeout(later)
    const wait = shown + GAP - performance.now()
    if (wait <= 0 || focus) return render(ready, focus)
    later = setTimeout(() => open === href && render(ready, focus), wait)
  } catch {
    if (open === href) location.assign(href)
  }
}

// ---- getting around ----

/** Open an address and bring the wheels round to it. */
function go(href: string, { push = true, focus = false } = {}) {
  const wanted = href === '/' && all[0] ? hrefOf(all[0]) : href
  const known = all.some((a) => hrefOf(a) === wanted)
  if (!known && href !== '/about/') return false
  if (push && href !== open) history.pushState({ href }, '', href)
  heading = Math.sign(place(wanted) - titles.at) || 1
  show(href, { focus })
  if (!known) return true
  // the home page, and anything outside the category, need every title
  if (href === '/' || place(wanted) < 0) choose(everything)
  if (place(wanted) !== titles.goal) titles.spin(place(wanted))
  else settle()
  return true
}

/** Back to the top of the page, and open a closed wheel there. */
function toTop() {
  const page = stage.firstElementChild!
  if (page.scrollTop <= 0) return unfold()
  opening = true
  page.scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' })
}

document.addEventListener('click', (e) => {
  const a = (e.target as Element).closest<HTMLAnchorElement>('a[href^="/"]')
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  if (titles.dragged) return e.preventDefault()
  if (a.hasAttribute('aria-current')) {
    // the open title: back to the top, which also opens a closed wheel
    e.preventDefault()
    toTop()
  } else if (go(hrefOf(a), { focus: stage.contains(a) })) e.preventDefault()
})

names.forEach((name, i) =>
  name.addEventListener('click', () => {
    if (closed()) return toTop()
    if (topics.dragged || i === topics.goal) return
    choose(i)
  }),
)

addEventListener('popstate', (e) =>
  go(e.state?.href ?? location.pathname, { push: false }),
)

addEventListener('keydown', (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return
  const target = e.target as Element
  if (stage.contains(target) || target === box) return
  const onTopics = topics.el.contains(target)
  const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
  if (step && all.length) {
    e.preventDefault()
    const dial = onTopics ? topics : titles
    const i = dial.clamp(dial.goal + step)
    if (dial.el.contains(target)) dial.items[i].focus({ preventScroll: true })
    if (onTopics) choose(i)
    else go(hrefOf(titles.items[i]), { push: false })
  } else if (e.key === 'ArrowLeft' && titles.el.contains(target)) {
    names[topics.at]?.focus({ preventScroll: true })
  } else if (e.key === 'ArrowRight' && onTopics) {
    titles.items[titles.at]?.focus({ preventScroll: true })
  } else if (/^[\p{L}\p{N}]$/u.test(e.key) && titles.el.contains(target)) {
    // typing while on the titles starts a search with that letter
    openFind()
  }
})

// ---- find ----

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
  const nameOf = (a: Element) => ` ${a.textContent!.trim().toLowerCase()}`
  // the start of a word first, then anywhere, then a year
  const found =
    all.find((a) => nameOf(a).includes(` ${text}`)) ??
    all.find((a) => nameOf(a).includes(text)) ??
    all.find((a) => a.dataset.year === text)
  if (found) {
    delete find.dataset.miss
    go(hrefOf(found), { push: false })
  } else {
    find.dataset.miss = ''
    status.textContent = 'no title matches'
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

let ticked = 0
function tick() {
  // a fast wheel would only buzz
  if (!sound || performance.now() - ticked < 28) return
  ticked = performance.now()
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

// ---- light and dark ----

const theme = $<HTMLButtonElement>('#theme')
const night = matchMedia('(prefers-color-scheme: dark)')
const root = document.documentElement

function setTheme(dark: boolean) {
  root.dataset.theme = dark ? 'dark' : 'light'
  theme.setAttribute('aria-pressed', String(dark))
  theme.title = dark ? 'switch to light' : 'switch to dark'
}
setTheme(root.dataset.theme === 'dark')
// only for this visit: the site always opens the way the device is set
theme.addEventListener('click', () => setTheme(root.dataset.theme !== 'dark'))
night.addEventListener('change', () => setTheme(night.matches))

// ---- start ----

pages.set(open, read(document))
watch(stage.querySelector<HTMLElement>('.page')!)
history.replaceState({ href: open }, '')
titles.el.append(...titles.items) // so tab goes from top to bottom
topics.el.append(...names)
mark()
warm(titles.at)
document.fonts.ready.then(() => {
  topics.measure()
  titles.measure()
  new ResizeObserver(() => line.fit()).observe(titles.el)
  topics.arrive()
  titles.arrive()
  const digits = stage.querySelector<HTMLElement>('.lost')
  if (digits) lost(digits, tick)
})
