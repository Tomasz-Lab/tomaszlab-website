# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Lab website for Tomasz-Lab/tomaszlab-website, published at https://tomaszlab.org/ (custom domain set in repo Settings → Pages, served from the root, so `baseurl` is empty). Jekyll static site deployed to GitHub Pages from `main` via [.github/workflows/pages.yml](.github/workflows/pages.yml). Sample content is still the zeikar.github.io template. No JS/Node toolchain. No test suite. If the domain is ever removed, set `url` and `baseurl` in [_config.yml](_config.yml) back to the github.io project path, or the CSS and JS paths break.

## Commands

- `bundle install` — install gems (Ruby + Bundler required)
- `bundle exec jekyll serve` — dev server at http://127.0.0.1:4000/lab-website/, auto-rebuild
- `bundle exec jekyll build` — production build to `_site/`

## Non-obvious architecture

### OG images come from a plugin, not from front matter

[_plugins/og_image.rb](_plugins/og_image.rb) runs at `post_read` and auto-fills `page.image` with `https://dogimg.vercel.app/api/og?url=<page-url>` whenever a doc lacks an explicit `image:`. Coverage: **`site.documents`** (posts + every collection doc, including `_projects/*.md`) plus **top-level pages with `layout: default`**. `jekyll-seo-tag` then emits `og:image` / `twitter:image` from `page.image`. Don't add a layout-level OG-image fallback in [_layouts/default.html](_layouts/default.html) — it would be dead code under this plugin.

A project's explicit `image:` is therefore also its `og:image`, so keep it PNG (not every link-preview crawler reads WebP). For display, [_includes/image-src.html](_includes/image-src.html) swaps in a same-named `.webp` sibling when one exists in `site.static_files`; the home card and the project page both go through it.

### SEO signals live in the layout, not in _config.yml

[_layouts/default.html](_layouts/default.html) injects:

- WebSite JSON-LD with `alternateName` — homepage only (gated on `page.url == '/'`)
- `<link rel="alternate" hreflang>` (en / ko / x-default) — for any page with `translations:` in front matter

When debugging Google/social cards, check the layout AND [_plugins/og_image.rb](_plugins/og_image.rb) before `_config.yml`.

### Navigation

The header is a Liquid list in [_layouts/default.html](_layouts/default.html): Home, People (`/members/`), Research, Collaborators, Join Our Team, Contact, plus a GitHub icon from `site.github_username`. Research is a landing page (`research.html`) with buttons to Projects, Tools, and Publications, not a dropdown; it stays highlighted on those sub-pages. There is no About page and no language switcher.

### Home seminar schedule

The schedule on the home page comes from a Google Sheet (`seminars_sheet_id` in [_config.yml](_config.yml)), read live in the browser by [assets/js/home.js](assets/js/home.js) through the gviz JSON endpoint, limited to columns B (name), D (title), G (date) so the email column is never downloaded. If that fails, the script uses the build-time snapshot in [_data/seminars.csv](_data/seminars.csv), which the Pages workflow refreshes on every build and every Friday at 11:00 Europe/Warsaw (the `gate` job picks the right UTC cron for CET/CEST). Sorting and the upcoming/previous split happen in the browser against the current Europe/Warsaw time, so seminars move on their own. If someone reorders the sheet's columns, update the `select B,D,G` query in both places.

### Join Our Team content is data

[join.html](join.html) renders one collapsed `<details>` per entry in [_data/positions.yml](_data/positions.yml) (`id`, `title`, `description`, `positions` with `title` and optional `url`). An empty or missing `positions` list shows "No open positions at the moment."; the description stays visible either way. `id` doubles as an anchor, and the hash handler in [assets/js/main.js](assets/js/main.js) opens a `<details>` whose id matches the URL hash.

### Publications are a collection, filled by a GitHub Action

Each paper is `_publications/<slug>.md`, `output: false`. Front matter: `title`, `authors` (ordered list of `name` and optional `person`), `pub_date` (`YYYY`, `YYYY-MM` or `YYYY-MM-DD`), optional `doi`, `pmid`, `abstract`. Use `pub_date`, not `date`: Jekyll reserves `date` on collection documents and rejects partial dates. `person` is a member file name (slug), so keep member file names stable. Renaming a member's `name` is safe; renaming the file breaks links, and the build fails on a link to a missing person.

[_plugins/publications.rb](_plugins/publications.rb) sets each paper's `sort_key` and fills `member.publications` (newest first) for [_includes/member-card.html](_includes/member-card.html) and [_includes/member-pubs.html](_includes/member-pubs.html). `/publications/` lists papers newest first. Names link to `/members/#<slug>`, and that card opens from the hash.

Contributors use [publications/submit.html](publications/submit.html). It imports PubMed (E-utilities, browser CORS), matches People from [assets/data/people.json](assets/data/people.json), checks duplicates against [assets/data/publications.json](assets/data/publications.json), and keeps a draft in localStorage. Submitting opens a GitHub issue with a `<!-- data: {...} -->` JSON block. [.github/workflows/publication-submission.yml](.github/workflows/publication-submission.yml) runs [.github/scripts/publication-submit.mjs](.github/scripts/publication-submit.mjs): it requires write access to the repo, validates, writes the file, builds the site, opens a PR, and comments the PR link on the issue. Failures are commented on the issue, and editing the issue retries. The PR branch is `publication/<slug>`. Merging to `main` deploys through `pages.yml`.

Weekly sync: [.github/workflows/publication-sync.yml](.github/workflows/publication-sync.yml) runs [.github/scripts/publication-sync.mjs](.github/scripts/publication-sync.mjs) every Monday 06:00 UTC (and on demand). It reads the optional `orcid:` field (`0000-0000-0000-0000`) of every `_members/*.md`, asks OpenAlex for works by those ORCIDs, and writes `_publications/<slug>.md` (title, authors, `pub_date`, DOI, PMID, abstract) for anything not already on the site. Authors link to profiles by ORCID, then by exact name. Retractions, corrections, errata, paratext and anything OpenAlex flags as retracted are skipped. Each entry gets a `kind` (`article`, `preprint` for arXiv/bioRxiv, or `dataset` for Zenodo and similar) and a `venue`; `/publications/` shows the three kinds as separate sections, and entries without `kind` count as articles. A work counts as already present when its DOI, PMID or normalised title matches an existing entry, so a preprint of a listed paper is skipped. Everything lands in one pull request on branch `publication-sync` (force-pushed from `main` each run, one open PR at a time); merging is the approval. To stop a rejected paper from coming back, add its DOI or OpenAlex id to [_data/publication_ignore.yml](_data/publication_ignore.yml). OpenAlex needs the repo secret `OPENALEX_API_KEY` (free key from https://openalex.org/settings/api); without it, requests share a small per-IP budget that GitHub's runners exhaust. Papers without a DOI or PMID in OpenAlex can still be added with the form.

Repo setting needed: Settings → Actions → General → "Allow GitHub Actions to create and approve pull requests". PRs opened with `GITHUB_TOKEN` do not start other workflows, so the Action runs the build itself.

### Members are a collection, like projects

`/members/` replaces the old resume page (`/resume/` and `/resume-ko/` redirect there). People are `_members/*.md` with `output: false`, so the bio expands on the members page and a person does not get a URL. Current `group` values are `leader`, `postdoc`, `phd`, `staff`, or `masters` (ordered by `sequence`). Alumni use `group: alumni` with `alumni_group` matching those same role keys, plus optional `years`, `end_year` (used to sort most recent first via `alumni_sort`), and `destination` (list of Markdown strings). `position` is shown on every card. The markdown body is the bio; alumni cards do not open one. `image` is the portrait (PNG, optional `.webp` sibling via [_includes/image-src.html](_includes/image-src.html)); when omitted, cards show `assets/images/members/placeholder.png`. `orcid` (optional) is the person's ORCID iD; the weekly publication sync uses it to find their papers. [_plugins/projects.rb](_plugins/projects.rb) links `_projects/*.md` (`members:` list of member slugs) to `member.projects` and `project.member_docs` automatically, failing the build on an unknown slug.

### Sitemap is hand-rolled

The site does **not** use `jekyll-sitemap` despite the Gemfile listing — it's not in the `plugins:` array in [_config.yml](_config.yml). [sitemap.xml](sitemap.xml) is a manual sitemap index pointing at [sitemap-main.xml](sitemap-main.xml) — pages, posts, projects, plus paths from `extra_sitemap_urls:` in `_config.yml`. [robots.txt](robots.txt) is Liquid and points at that index.

### Project ordering

`_projects/*.md` are sorted by integer `sequence:` in front matter on the home page and in [sitemap-main.xml](sitemap-main.xml). `sequence` is the curated display order ("listed here by preference"); `gadget_no` is the UNIT number by build order and never changes. New project entries need both. If `demo_url` contains `site.url`, it auto-joins the sitemap — don't also list it in `extra_sitemap_urls`.

### Manifest needs empty Jekyll front matter

[assets/images/site.webmanifest](assets/images/site.webmanifest) starts with `---` / `---` so Jekyll runs Liquid on it. Without that, `{{ site.title }}` ships as a literal string. The IDE will flag the file as invalid JSON — that's expected; Jekyll strips the front matter at build time.

## Content tone

Home copy intentionally lean playful and self-deprecating to match the `(>_<)` favicon. The members page stays straightforward. Don't carry that tone into home, or vice versa.

Project pages have no shared template. Open with a paragraph that says what the thing is, then build sections around that project's strongest technical points, with project-specific headings and details checked against the source repo. The old Overview / Key Features / Challenges / What I Learned / Impact skeleton is retired. `description` is both the card text and the hero summary; the card shows the first 6 `tech_stack` items, listed without version numbers. Link sibling projects as `/projects/<name>/`.

In `.html` page bodies, HTML-escape angle brackets in copy: `(&gt;_&lt;)`, not `(>_<)`. Kramdown only processes `.md`, but the HTML parser can still misread a bare `<`.
