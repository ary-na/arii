import sitemap from '@astrojs/sitemap'
import { defineConfig } from 'astro/config'

export default defineConfig({
  site: 'https://arii.dev',
  integrations: [sitemap()],
  vite: {
    resolve: {
      alias: {
        '@layouts': new URL('./src/layouts', import.meta.url).pathname,
        '@scripts/*': new URL('./src/scripts', import.meta.url).pathname,
        '@/*': new URL('./src', import.meta.url).pathname,
      },
    },
  },
})
