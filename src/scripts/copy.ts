/**
 * A copy button beside every block of code. It always shows, and stays put while
 * a long line scrolls. Made here because it can do nothing without JavaScript.
 */

const ICON = `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
  <path class="sheets" d="M9.5 8.5h8a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 8 18v-8a1.5 1.5 0 0 1 1.5-1.5zM5 15.5V6a1.5 1.5 0 0 1 1.5-1.5H15"/>
  <path class="done" d="m5.5 12.5 4.5 4.5 8.5-9.5"/>
</svg>`

export function copyButtons(page: HTMLElement, say: (text: string) => void) {
  for (const pre of page.querySelectorAll('pre')) {
    const block = document.createElement('div')
    block.className = 'code'
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'copy'
    button.title = 'copy'
    button.setAttribute('aria-label', 'copy this code')
    button.innerHTML = ICON
    pre.replaceWith(block)
    block.append(pre, button)

    let back: ReturnType<typeof setTimeout> | undefined
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(pre.textContent!.trimEnd())
      } catch {
        // not allowed here: select it, ready to copy by hand
        getSelection()?.selectAllChildren(pre)
        return say('the code is selected')
      }
      say('copied')
      button.classList.add('copied')
      clearTimeout(back)
      back = setTimeout(() => button.classList.remove('copied'), 1600)
    })
  }
}
