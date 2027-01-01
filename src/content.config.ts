import { defineCollection } from 'astro:content'
import { glob } from 'astro/loaders'
import { z } from 'astro/zod'
import { TOPICS } from '@/consts'

const blog = defineCollection({
  loader: glob({ base: './src/content/blog', pattern: '**/*.{md,mdx}' }),
  schema: z.object({
    title: z.string(),
    /** What search engines show instead, when people look for other words. */
    searchTitle: z.string().optional(),
    /** One sentence for search results and shared links. Not shown on the page. */
    description: z.string(),
    pubDate: z.coerce.date(),
    topic: z.enum(TOPICS),
    updatedDate: z.coerce.date().optional(),
    /** Shows in `npm run dev`, never in a normal build. */
    draft: z.boolean().default(false),
  }),
})

export const collections = { blog }
