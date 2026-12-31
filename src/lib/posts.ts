import { getCollection, type CollectionEntry } from 'astro:content'
import { TITLE_LIMIT } from '@/consts'

export type Post = CollectionEntry<'blog'>

const showDrafts = import.meta.env.DEV || process.env.DRAFTS === '1'
const warned = new Set<string>()

/** Every post, newest first: the order of the wheel. */
export async function getPosts(): Promise<Post[]> {
  const posts = await getCollection('blog', (p) => showDrafts || !p.data.draft)
  for (const { id, data } of posts) {
    if (data.title.length > TITLE_LIMIT && !warned.has(id)) {
      warned.add(id)
      console.warn(
        `[titles] "${data.title}" is ${data.title.length} characters. Up to ${TITLE_LIMIT} fits the wheel at full size.`,
      )
    }
  }
  return posts.sort(
    (a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf(),
  )
}

export const postHref = (post: Post) => `/blog/${post.id}/`

export const formatDate = (date: Date) =>
  date
    .toLocaleDateString('en-AU', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    })
    .toLowerCase()
