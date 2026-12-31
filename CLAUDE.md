# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Commands

```bash
npm run dev       # Astro dev server, drafts included
npm run build     # production build to dist/ (DRAFTS=1 includes drafts)
npm run preview   # serve the production build locally
npm run check     # astro check (types + content schema)
npx prettier --no-semi --single-quote --plugin prettier-plugin-astro --write src
```

There is no ESLint config and no test suite. `.prettierrc` is gitignored, so pass the flags above. Run check and prettier before considering a change done.

## Design

The site is about the posts, not the author: nothing about Arian outside `/about/`. Keep it near-monochrome, quiet and simple. The one memorable thing is the wheel. Headings are lowercase, body text is sentence case, and no em dashes.

## Architecture

**Pages.** Every post is a real static page at `/blog/<file name>/`. `src/pages/index.astro` shows the newest post. `/about/`, `404` and `rss.xml` are the only other pages. `/blog/` and `/work/` redirect home. All of them use `src/layouts/Wheel.astro`, which prints the head tags, every title as a link, and the page content.

**Content.** `src/content/blog/*.mdx`, schema in `src/content.config.ts`: `title`, `description`, `pubDate`, `topic` (one of `TOPICS` in `src/consts.ts`), optional `updatedDate` and `draft`. Titles over `TITLE_LIMIT` (35) warn at build. Always list posts with `getPosts()` from `src/lib/posts.ts`, which hides drafts and sorts newest first.

**The wheel** (`src/scripts/wheel.ts`) is an enhancement on top of those links. The list is a scroller; `bend()` curves it, `turn()` moves it by hand (scroll, drag or touch) with a notch at every title, tuned by `PUSH`, `GRIP` and `COAST`, `pass()` opens the title crossing the middle, `settle()` runs when it stops and updates the address. `sort(topic)` keeps one topic on the wheel, so `links` is what is showing and `all` is every post. `go(href)` is the one way to open a page from a click, key, search or history event. Pages are fetched, cached and swapped into `#stage`. The current address comes from `data-href` and `history.state`, not `location`. Without JavaScript the wheel is a plain list and all links work, so keep it that way.

**Styles.** One file, `src/styles/site.css`, inlined into each page. Light and dark colours are `light-dark()` pairs on `:root` and follow the system setting. Layout sizes are custom properties on `.split`. There are three layouts: wide, short or medium (tighter, still two sides), and narrow (wheel above the post, closing to one title while reading). Titles up to two steps from the middle must stay at 4.5:1 contrast.

**Font.** Schibsted Grotesk, self-hosted in `public/fonts` and preloaded in `Wheel.astro`.

**Path aliases** are in `tsconfig.json` only; Astro reads them from there.

## Deploy

Pushing to the **`production`** branch (not `main`) triggers `.github/workflows/*` → build → sync to S3 → CloudFront invalidation → IndexNow submission (`src/scripts/indexnow.ts`, needs `INDEXNOW_KEY`). S3 sync runs in two passes: HTML/JSON/XML/txt are uploaded first with `no-cache`, then hashed assets (JS/CSS/fonts/images) are synced with a 1-year immutable cache and `--delete` (deletion runs last on purpose, so nothing is removed before the no-cache pass completes). `main` is the working branch; merging/pushing to `production` is what actually ships.
