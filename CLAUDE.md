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

**Content.** `src/content/blog/*.mdx`, schema in `src/content.config.ts`: `title`, `description`, `pubDate`, `topic` (one of `TOPICS` in `src/consts.ts`), optional `searchTitle` (the title search engines get), `updatedDate` and `draft`. Titles over `TITLE_LIMIT` (35) warn at build. Always list posts with `getPosts()` from `src/lib/posts.ts`, which hides drafts and sorts newest first. With no posts the wheel holds one title, `EMPTY_TITLE`, which links home.

**The two wheels** are an enhancement on top of those links: categories on the left, titles on the right. `src/scripts/dial.ts` is one wheel you can turn. It draws its items on a curve every frame, takes scroll and mouse drags with a notch at every item (`PUSH`, `GRIP`, `COAST`), follows a finger one to one with no notches, running on after a flick, stopping at a touch and bouncing at the ends like the iPhone picker (`FLING`, `BOUNCE`), only shows items that fit whole (at most five, and the `--clear` padding in the CSS), and `set()` turns it a quarter of the way round and stops on a new set of items. `src/scripts/wheel.ts` makes the two and joins them: `pick()` puts a category on the title wheel as it passes and opens its newest post, posts open as their titles pass the middle, `settle()` updates the address once a wheel stops, and `go(href)` is the one way to open a page from a click, key, search or history event. `roll()` brings the body of a post in (the date, title and next link are just there) from the top down with the wheel's own spring, curve and direction (`rollOn()`), quicker and smaller the faster titles go by. A still strip of shade (`.band`) marks the row in the middle across both wheels; a line, a bubble and a box were all tried and dropped. `arrange()` puts the first thing in the middle ("all", the newest post) and the rest below and above it in turn, so posts get older away from the middle both ways. The wheels are not endless. Every category always shows. The 404 page has three small ones that spin to 4 0 4 (`src/scripts/lost.ts`). `titles.items` is what is on the wheel in that order and `all` is every post, newest first. Pages are fetched, cached and swapped into `#stage`. The current address comes from `data-href` and `history.state`, not `location`. Without JavaScript the titles are a plain list, the categories are hidden and all links work, so keep it that way.

**Smoothness.** Frames only change `transform` and `opacity`; sizes are read in one go in `#fit()`, and `show()` leaves `GAP` between pages. Do not read layout or animate anything else while a wheel turns.

**Styles.** One file, `src/styles/site.css`, inlined into each page. Light and dark colours are `light-dark()` pairs on `:root` and always open in the system setting, set as `data-theme` in the head before anything is drawn. The sun and moon (`#theme`) switches it for the visit only; the choice is not kept, on purpose. Layout sizes are custom properties on `.split`. There are three layouts: wide, short (tighter, still two sides), and under 1240px (wheel above the post, closing to one category and title while reading and staying closed until a firm pull from the top, `src/scripts/pull.ts`, or a tap on either). The post is always in the middle of the whole window, which is why the side with the wheels gets slimmer on small laptops; only a phone on its side is too small for that. Every title that shows must stay at 4.5:1 contrast and fit on one line.

**Code.** `src/scripts/copy.ts` puts a copy button beside every `pre`. It always shows, on purpose.

**Search.** `Wheel.astro` prints everything search engines and shared links read: title, description, one canonical address, dates, structured data and `public/share.png` (1200x630, change `?v=` with it). `astro.config.ts` puts each post's date in the sitemap.

**Font.** Schibsted Grotesk, self-hosted in `public/fonts` and preloaded in `Wheel.astro`.

**Path aliases** are in `tsconfig.json` only; Astro reads them from there.

## Deploy

Pushing to the **`production`** branch (not `main`) triggers `.github/workflows/*` → build → sync to S3 → CloudFront invalidation → IndexNow submission (`src/scripts/indexnow.ts`, needs `INDEXNOW_KEY`). S3 sync runs in two passes: HTML/JSON/XML/txt are uploaded first with `no-cache`, then hashed assets (JS/CSS/fonts/images) are synced with a 1-year immutable cache and `--delete` (deletion runs last on purpose, so nothing is removed before the no-cache pass completes). `main` is the working branch; merging/pushing to `production` is what actually ships.
