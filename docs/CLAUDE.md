# CLAUDE.md — Context for AI-Assisted Editing

This file gives Claude (or any AI assistant) the full context needed to
help maintain this website correctly without asking basic questions.

---

## Project identity

**Site:** prachandpraveer.com — personal website of Hindi author Prachand Praveer
**Hosting:** GitHub Pages, repo `WebEdits/WebEdits.github.io`, branch `master`
**Custom domain:** `prachandpraveer.com` → CNAME → `WebEdits.github.io`
**Primary language:** Hindi (हिन्दी). English is secondary via a toggle.

## Architecture

**Static website. No site build step or frontend framework.** Node/npm scripts
are used only for local editing, feed generation, and tests.

- `index.html` — the main page (Hindi primary, English via JS toggle)
- `posts.html` — blog post pages, reads the index and lazy-loads each body file
- `admin/` — local-only WYSIWYG post editor
- `scripts/admin-server.js` — local editor server and post/image API
- `assets/css/style.css` — all styles, uses CSS custom properties
- `assets/js/main.js` — all JS logic; fetches JSON, renders content, handles lang switch
- `data/books.json` — all book data, both languages
- `data/reviews.json` — scholarly endorsements, flat array grouped by `canonical_id` at render time
- `data/news-articles.json` — press/media quotes (Media → News & Articles), flat array
- `data/interviews.json` — interview links (Media → Interviews), flat array
- `data/essays.json` — published essays by the author (Media → Published Essays), flat array
- `data/talks.json` — YouTube talks / video appearances
- `data/posts.json` — blog post index (metadata and bilingual excerpts)
- `data/posts/{id}.json` — full body blocks for one post
- `assets/images/posts/` — uploaded post images
- `data/news.json` — announcements shown as a banner at top of page
- `assets/images/covers/` — book cover images, one per book, named `{book.id}.jpg`
- `assets/images/reviewers/` — reviewer photos referenced by `reviews.json`

## Language system

- `<html lang="hi">` is the default (set in `index.html`)
- JS reads `document.documentElement.lang` to determine which text to show
- Content elements use `data-hi="..."` and `data-en="..."` attributes for static text
- Dynamic content (books, reviews) is rendered from JSON using `t(obj)` helper
  which returns `obj[lang]` — so every JSON string field is `{ "hi": "...", "en": "..." }`
- Language preference is stored in `localStorage` key `pp-lang`
- Toggling language re-renders all dynamic sections; no page reload

## Key JS functions (in main.js)

| Function | Purpose |
|----------|---------|
| `setLang(lang)` | Switches language, updates DOM, re-renders all dynamic content |
| `renderBooks()` | Reads `allBooks`, renders into `#books-grid` |
| `renderFilterButtons()` | Builds genre filter buttons from book data |
| `renderReviews()` | Renders `allReviews`, grouped by `canonical_id`, into `#reviews-accordion` |
| `renderNewsArticles()` | Renders `allNewsArticles` (sorted newest-first) into `#news-articles-grid` |
| `renderInterviews()` | Renders `allInterviews` (sorted newest-first) into `#interviews-grid` |
| `renderEssays()` | Renders `allEssays` (sorted newest-first) into `#essays-grid` |
| `renderTalks()` | Renders `allTalks` (video cards + text list) into `#talks-grid` |
| `renderPostsSnippet()` | Renders latest 3 of `allPosts` into `#posts-snippet` |
| `renderNews()` | Renders `allNews` (sorted newest-first) into `#news-banner`; auto-rotates with dot nav if more than one item |
| `renderStaticText()` | Swaps `data-hi`/`data-en` attributes across the DOM |
| `t(obj)` | Returns `obj[lang]` — the current-language string from a bilingual object |

## Data contracts

### books.json — array of book objects

Required fields: `id`, `year`, `genre`, `title`, `description`
Optional: `date`, `subtitle`, `publisher`, `isbn`, `cover`, `new_edition`, `latest_edition`,
`links`, `canonical_id`, `edition`, `edition_label`, `coming_soon`

`coming_soon: true` marks a book as announced but not yet available: it shows a
diagonal "Coming Soon" ribbon on its card, a badge in the detail modal instead of
the `new_edition` badge, and suppresses the modal's buy links regardless of what's
in `links`.

The book grid (`renderBooks`) sorts by `bookSortKey(b) = b.date || String(b.year)`
(string-compared, descending), falling back to `edition` as a tiebreaker. `date`
(`"YYYY-MM"`/`"YYYY-MM-DD"`) is optional but should be added whenever a book would
otherwise share a bare `year` with other books in a chronologically meaningful way —
a bare year always sorts before any dated book in the same year (since `"2026"` is a
string-prefix of `"2026-07"`), so year-only entries can otherwise rank below an older
book's edition bump that happens to have a higher `edition` number.

`genre` is `{ "key": "...", "hi": "...", "en": "..." }`. **`genre.key` is what the filter
buttons actually match on** (`renderFilterButtons`/`renderBooks` in `main.js`) — `genre.hi`/
`genre.en` are display-only. A book missing `genre.key` still shows under "All" but
silently disappears from every specific genre filter. Valid key/hi/en triples currently
in use (filter buttons are generated from whatever keys exist in the data, so this list
is descriptive, not enforced by code):
- `{ "key": "hindi-poetics", "hi": "हिन्दी काव्य", "en": "Hindi Poetics" }`
- `{ "key": "hindi-nonfiction", "hi": "हिन्दी कथेतर गद्य", "en": "Hindi Non-Fiction" }`
- `{ "key": "english-fiction", "hi": "English Fiction", "en": "English Fiction" }`
- `{ "key": "english-nonfiction", "hi": "English Non-Fiction", "en": "English Non-Fiction" }`

`links` keys: `amazon_in`, `flipkart`, `amazon_com`, `dkprintworld` (all optional)

Multi-edition books share a `canonical_id` (defaults to `id` if absent) across their
edition entries; `edition` (number) and `edition_label` (bilingual string) distinguish
the editions in the book-detail modal's "Other Editions" list. `reviews.json` and
`news-articles.json` link to books via this same `canonical_id`.

### reviews.json — flat array of scholarly endorsements/reviews

Fields: `id`, `type` (`"review"` or `"testimonial"`), `canonical_id`, `date` (YYYY-MM),
`photo` (optional), `bio`, `quote`, `attribution`, `role`, `source`, `url`, `archive_url`

Grouped by `canonical_id` at render time into an accordion (`renderReviews`), ordered by
the linked book's year. `canonical_id` must match a book's `canonical_id`/`id`.

### news-articles.json — flat array of press/media quotes (Media → News & Articles)

Fields: `id`, `source`, `date`, `canonical_id`, `quote`, `attribution`, `url`, `archive_url`

### interviews.json — flat array (Media → Interviews)

Fields: `id`, `source`, `date`, `title`, `url`, `archive_url`

### essays.json — flat array of published essays by the author (Media → Published Essays)

Fields: `id`, `title`, `source`, `date`, `url`, `archive_url`

All three Media data files render into the same `.media-card` component in a plain
wrapping grid (`renderNewsArticles`/`renderInterviews`/`renderEssays`), sorted by `date`
descending — no accordion, no carousel; every card is a single directly-clickable link.

### talks.json — array of talk/appearance objects

Entries with a non-empty `videos[]` (each `{ youtube_id, date, title }`) render as
embedded video cards, one per video, under a shared `seriesTitle`/`description`. Entries
with no `videos` render as a plain text list item using `date`/`title` directly.

### posts.json and posts/{id}.json — blog posts

Each `posts.json` entry is a lightweight index record with `id`, `date`
(YYYY-MM-DD), `tags[]`, bilingual `title`, optional cover `image`, and bilingual
`excerpt`. `data/posts/{id}.json` holds the post's `body[]` array of typed
paragraph, heading, and image blocks. Paragraph and heading text can contain
safe inline formatting. The homepage reads the index; `posts.html` loads each
body on demand. Use the local editor (`npm run admin`) rather than editing
these post files by hand.

### news.json — array of announcement objects

Fields: `id`, `date` (YYYY-MM), `type`, `title`, `body`, `book_id` (optional), `link` (optional)
All items are displayed in the banner, sorted newest-first by `date`; with more than
one item they auto-rotate every 6s with dot navigation. Empty array `[]` hides the banner.

## CSS custom properties (design tokens)

All in `:root` at top of `style.css`:

```css
--ink:          #1a1208;   /* primary text / dark backgrounds */
--paper:        #faf7f2;   /* main background */
--paper-2:      #f0ebe0;   /* secondary sections */
--paper-3:      #e5ddd0;   /* tertiary sections */
--saffron:      #c8660a;   /* primary accent / CTAs */
--saffron-d:    #a8520a;   /* darker saffron for hover */
--saffron-pale: #f5e6d3;   /* pale saffron for hover backgrounds */
--muted:        #6b5e4a;   /* secondary text */
--serif:        'EB Garamond', Georgia, serif;
--sans:         'DM Sans', system-ui, sans-serif;
```

## Contact form

The form in `index.html` posts to Formspree. Look for:
```
action="https://formspree.io/f/YOUR_FORMSPREE_ID"
```
Replace `YOUR_FORMSPREE_ID` with the actual ID from formspree.io.
Formspree relays submissions to Prachand's private email — his address is never in the HTML.

## Maintainers

- **Pankaj Parag** — primary technical maintainer
- **Parimal Parag** — editor
- **Prachand Praveer** — content owner and author

## What NOT to do

- Do not add jQuery, Bootstrap, or any npm package (npm is used only for `devDependencies` —
  Playwright and `serve` — never for anything shipped to the browser)
- Do not add new top-level HTML pages without good reason — `index.html` is still the
  main single-page site; `posts.html` is the one deliberate exception, for full blog posts
- Do not hardcode book data in `index.html` — all books must go in `data/books.json`
- After changing `data/*.json`, `index.html`, `posts.html`, or `assets/js/main.js`, run
  `npm test` (Playwright) before considering the change done — see "Testing" below
- Do not expose Prachand's email address anywhere in the HTML or JS
- Do not edit the `CNAME` file (it controls the custom domain)
- Do not push directly to a branch other than `master` (GitHub Pages serves master)

## Testing

Playwright browser tests and Node's built-in test runner live in `tests/`,
one file per site section. `playwright.config.js` boots `npx serve -l 4000` automatically
as a `webServer` and points `baseURL` at it, so tests always run against the real static
files, not a mock.

```bash
npm install && npx playwright install --with-deps chromium   # first time only
npm test                                                     # run everything
npm run test:admin                                           # local editor API tests
npx playwright test tests/books.spec.js                      # run one spec
npm run test:ui                                               # interactive debugging
```

Full instructions (including how to preview the site manually over a remote/VS-Code-tunnel
session) are in `docs/EDITING_GUIDE.md`.

## Common tasks

**Add a new book:** Edit `data/books.json`, add object at top of array (include `genre.key`!),
upload cover to `assets/images/covers/{id}.jpg`, then `npm test`

**Mark a book as having a new edition:** Set `"new_edition": true` and `"latest_edition": "Nth edition, YYYY"` in its JSON object

**Add a review/endorsement:** Edit `data/reviews.json`, add to the flat array

**Add a News & Articles item:** Edit `data/news-articles.json`, add to the flat array

**Add an interview:** Edit `data/interviews.json`, add to the flat array

**Add a published essay:** Edit `data/essays.json`, add to the flat array

**Post an announcement:** Edit `data/news.json`, add object at top of array

**Create/edit/delete a post:** Run `npm run admin`, then open
`http://127.0.0.1:4173/admin/`. Save locally, preview, then commit and push.

**Update bio:** Edit `data-hi` and `data-en` attributes on `.hero__bio` in `index.html`

**Activate contact form:** Replace `YOUR_FORMSPREE_ID` in `index.html` form action

**Deploy:** `npm test && git add . && git commit -m "message" && git push origin master`
