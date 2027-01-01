# arii.dev

A small weblog about how I make, organise and automate things.

Live: https://arii.dev/

The site is two wheels, like the timer on an iphone: categories on the left, titles on the right. The title that stops in the middle opens beside it.

## stack

- [Astro](https://astro.build/) 7, built to static pages
- MDX for posts, plain CSS and a little TypeScript for the wheels
- S3 and CloudFront for hosting

## writing a post

Add a file to `src/content/blog/`. Its name becomes the address, so `husk.mdx` is `/blog/husk/`.

```yaml
---
title: "removing every last bit of an app"
description: "One sentence for search results and shared links."
pubDate: 2026-08-25
topic: make
draft: true
---
```

- The newest post sits in the middle of the wheel and is the home page. Posts get older above and below it.
- `searchTitle` is optional: a title for Google when people search for other words than the ones on the page.
- `topic` is `make`, `organise`, `automate` or `setup`. These are on the left wheel.
- Keep titles to 35 characters or fewer. The build warns about longer ones.
- `draft: true` shows a post in `npm run dev` and leaves it out of the build. Remove the line when it's ready.
- `Keys.astro` draws keyboard shortcuts and `Folders.astro` draws a folder.

## commands

```bash
npm install
npm run dev       # local site, drafts included
npm run check     # type checks
npm run build     # production build in dist/
DRAFTS=1 npm run build   # the same build with drafts included
```

Pushing to `production` puts the site live. Pushing to `main` does not.
