/**
 * The 404 page: three small wheels that spin to 4 0 4. They can be turned like the
 * others, and always find their way back.
 */
import { Dial } from './dial'

const BACK = 900 // how long they stay where they were turned to, in milliseconds

export function lost(el: HTMLElement, tick: () => void) {
  let turning = 0
  const wheels = [...el.querySelectorAll<HTMLElement>('.digit')].map((box) => {
    const items = [...box.children] as HTMLElement[]
    const home = Number(box.dataset.home)
    const light = (i: number) =>
      items.forEach((item, k) => item.classList.toggle('on', k === i))
    let back: ReturnType<typeof setTimeout> | undefined
    const dial = new Dial(
      box,
      items,
      home - 10,
      {
        pass: light,
        start() {
          clearTimeout(back)
          turning++
          el.classList.remove('still')
        },
        rest() {
          turning--
          el.classList.toggle('still', !turning)
          if (dial.at !== home) back = setTimeout(() => dial.spin(home), BACK)
        },
        tick,
        closed: () => false,
      },
      1,
    )
    light(home - 10)
    return { dial, home }
  })
  // one after the other, from left to right
  wheels.forEach(({ dial, home }, i) =>
    setTimeout(() => dial.spin(home), 250 + i * 160),
  )
}
