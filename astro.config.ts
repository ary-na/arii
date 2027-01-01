import mdx from '@astrojs/mdx'
import sitemap from '@astrojs/sitemap'
import { defineConfig } from 'astro/config'
import { existsSync, readFileSync } from 'node:fs'

/** When a post last changed, from its frontmatter, for search engines. */
function changed(url: string) {
  const id = url.match(/\/blog\/(.+)\/$/)?.[1]
  const file = ['mdx', 'md']
    .map((end) => `src/content/blog/${id}.${end}`)
    .find((path) => id && existsSync(path))
  if (!file) return
  const top = readFileSync(file, 'utf8').split(/^---$/m)[1] ?? ''
  const date = (name: string) =>
    top.match(new RegExp(`^${name}:\\s*['"]?([^'"\\n]+)`, 'm'))?.[1]
  const last = date('updatedDate') ?? date('pubDate')
  return last && new Date(last).toISOString()
}

export default defineConfig({
  site: 'https://arii.dev',
  trailingSlash: 'always',
  integrations: [
    mdx(),
    sitemap({ serialize: (page) => ({ ...page, lastmod: changed(page.url) }) }),
  ],
  // one plain style for code blocks, set in site.css
  markdown: { syntaxHighlight: false },
  // addresses from the old portfolio that people may still have
  redirects: { '/blog/': '/', '/work/': '/' },
  build: { inlineStylesheets: 'always' },
})
