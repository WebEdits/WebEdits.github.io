# प्रचण्ड प्रवीर — Official Website

**Live site:** [prachandpraveer.com](https://prachandpraveer.com)
**GitHub Pages source:** `WebEdits.github.io` (master branch)

---

## What this is

The personal website of Hindi author and cinema theorist Prachand Praveer.
Static site hosted on GitHub Pages with a custom domain. No build step required —
edit files, commit, push, and changes are live within ~60 seconds.

## Technology

| Concern | Solution |
|---------|----------|
| Hosting | GitHub Pages |
| Framework | None — vanilla HTML, CSS, JS only |
| Fonts | EB Garamond + DM Sans via Google Fonts |
| Website dependencies | None. Zero jQuery. Zero Bootstrap. |
| Local post editor | Node.js built-ins; no additional packages |
| Contact form | Formspree (free tier) — see EDITING_GUIDE.md |
| Language | Hindi (primary) + English toggle, single page |
| Dependabot alerts | None — no vendored libraries |

## File structure

```
/
├── index.html              ← Main page (Hindi primary, English toggle)
├── posts.html              ← Full blog post pages (index + per-post JSON)
├── admin/                  ← Local-only post editor
├── scripts/
│   ├── admin-server.js     ← Local editor and file API
│   └── build-feed.js       ← RSS feed generator
├── README.md               ← This file
├── assets/
│   ├── css/style.css       ← All styles — edit colours/fonts here
│   ├── js/main.js          ← All JS — renders books, reviews, news, posts
│   └── images/
│       ├── covers/         ← Book cover images (one per book)
│       ├── reviewers/      ← Reviewer photos (used by reviews.json)
│       ├── posts/           ← Images uploaded for posts
│       └── [existing gallery images]
├── data/
│   ├── books.json          ← All book data (both languages) ← EDIT HERE
│   ├── reviews.json        ← Scholarly endorsements, grouped by book ← EDIT HERE
│   ├── news-articles.json  ← Media: News & Articles quotes ← EDIT HERE
│   ├── interviews.json     ← Media: Interviews ← EDIT HERE
│   ├── essays.json         ← Media: Published Essays ← EDIT HERE
│   ├── talks.json          ← YouTube talks / video appearances ← EDIT HERE
│   ├── posts.json          ← Blog post index (metadata + summaries)
│   ├── posts/              ← One full post body per {id}.json
│   └── news.json           ← New releases, announcements ← EDIT HERE
├── tests/                  ← Playwright test suite — see "Development" below
├── docs/
│   ├── EDITING_GUIDE.md    ← How to add books, reviews, news, etc.
│   └── CLAUDE.md           ← Context for AI-assisted editing
└── CNAME                   ← Custom domain (do not edit)
```

## Quick reference

- **Add a new book** → edit `data/books.json` (see EDITING_GUIDE.md)
- **Add a review/endorsement** → edit `data/reviews.json`
- **Add a News & Articles item** → edit `data/news-articles.json`
- **Add an interview** → edit `data/interviews.json`
- **Add a published essay** → edit `data/essays.json`
- **Announce a new edition** → edit `data/news.json`
- **Create or edit a post** → run `npm run admin` and open `http://127.0.0.1:4173/admin/`
- **Change site colours** → edit CSS custom properties at top of `assets/css/style.css`
- **Update bio text** → edit the `data-hi` / `data-en` attributes in `index.html`
- **RSS feeds** → `feed.xml` (Hindi) and `feed-en.xml` (English) are generated from `data/*.json` by `npm run build:feed`; a GitHub Action rebuilds them automatically (see Deployment)
- **Add a gallery photo** → place image in `assets/images/`, add `<div class="gallery-item">` in `index.html`

## Development & testing

The site has a Playwright test suite (`tests/`) that loads real pages in a
browser and checks rendering, filters, language toggle, and modals. Run it
after any content or code change, before pushing:

```bash
npm install                                # first time only
npx playwright install --with-deps chromium # first time only
npm test
```

### Write posts in the local editor

The editor runs only on your computer. It does not create an internet-facing
admin login or publish anything automatically. Install Node.js, open a terminal
in the website repository, then start it with:

```bash
npm run admin
```

Open **http://127.0.0.1:4173/admin/** in your browser. Keep the terminal open
while editing; press **Ctrl+C** there to stop the server. The editor lets you:

- Create, search, edit, and delete posts; titles, summaries, and body text can
  be entered in Hindi and English.
- Add paragraphs, section headings, bold/italic/underlined text, tags, and
  optional cover art.
- Add pictures between text blocks, write captions in both languages, and see
  a live preview before saving.

Click **Save post** to write the post to this checkout. The index and content
are kept separately: `data/posts.json` stores each post's date, titles, tags,
cover path, and summaries; `data/posts/{id}.json` stores its body blocks.
Uploaded JPEG, PNG, GIF, and WebP files go into `assets/images/posts/`.
Deleting a post removes its index entry and body JSON, but keeps uploaded
images so a picture reused elsewhere is not accidentally deleted.

To publish saved changes, review the preview and then commit and push the
post's JSON and image files. For example:

```bash
git status
git add data/posts.json data/posts/ assets/images/posts/
git commit -m "Add or update a post"
git push origin master
```

GitHub Pages updates the public site after the push. The RSS feed workflow
rebuilds feeds when post data changes. If Prachand needs to log in and publish
from any device without using this repository checkout, use a hosted CMS such
as WordPress instead; this local editor intentionally has no remote login.

`npm test` spins up `npx serve` on `http://localhost:4000` automatically and
tears it down afterwards. To keep a server running so you can look at the
page yourself, run `npx serve -l 4000` directly — if you're working over a
VS Code remote tunnel with no local browser access to the machine, open the
**Ports** panel in VS Code (next to the Terminal tab), forward port `4000`,
and VS Code gives you an `https://` URL to open locally.

Full details, including all `npm run test:*` variants, are in
[docs/EDITING_GUIDE.md](docs/EDITING_GUIDE.md#how-to-test-your-changes-before-committing).

## Deployment

This site deploys automatically on every push to `master`:

```bash
npm test                                   # verify nothing broke
git add data/books.json
git commit -m "Add new book: [title]"
git push origin master
```

GitHub Pages serves the updated site within ~60 seconds.

### RSS feeds

`feed.xml` / `feed-en.xml` are generated, not hand-edited. The
`.github/workflows/feed.yml` Action rebuilds them on every push that changes
`data/` (and once a day, so items dated in the future appear on their date)
and commits the result as `github-actions[bot]`. **Run `git pull` before
starting new work** so you have its latest feed commit. To preview locally:
`npm run build:feed`.

## Domain

`prachandpraveer.com` → CNAME record → `WebEdits.github.io`
The `CNAME` file in this repo root tells GitHub Pages to serve on the custom domain.
Do not delete or edit the `CNAME` file.

## Maintainers

- Pankaj Parag (primary technical contact)
- Parimal Parag (editor)
- Prachand Praveer (content owner)
