import mdx from '@astrojs/mdx'
import sitemap from '@astrojs/sitemap'
import { defineConfig } from 'astro/config'

export default defineConfig({
  site: 'https://arii.dev',
  trailingSlash: 'always',
  integrations: [mdx(), sitemap()],
  // one plain style for code blocks, set in site.css
  markdown: { syntaxHighlight: false },
  // addresses from the old portfolio that people may still have
  redirects: { '/blog/': '/', '/work/': '/' },
  build: { inlineStylesheets: 'always' },
})
