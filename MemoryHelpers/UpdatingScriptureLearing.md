# Scripture Learning: WordPress Site Guide for Developers

*First prepared 27 November 2026 from an export of the site's custom code and WP-CLI output. **Revised 1 December 2026** using the source of the Bible Reader, Scripture Questions and Reading Tracker plugins, the Bible Questions templates, three database queries and part of `reader.js`. It contains no passwords or API keys. Items marked **To confirm** could not be verified from what was available.*

**What changed in this revision:** the Reader now documented as multi-version (KJV, ASV and Apocrypha), with its database tables, REST parameters and the exact places in `reader.js` and `bible-reader.php` that know about versions (section 5); the Questions and Tracker plugins described from source; new gotchas (section 8); a step-by-step procedure for adding a Bible version (section 5); and a new section 13 describing the **planned, not yet built** Ethiopian canon addition.

---

## 1. Overview

Scripture Learning is a Bible study site built on WordPress. The public site has:

- a Bible reader (KJV, ASV and Apocrypha text, with notes, highlights and reading progress)
- a daily prayer and daily verse
- study tools (maps, charts, family trees)
- a cross-reference explorer
- an AI-drafted Bible Questions section
- a searchable Prayer Library
- a private reading tracker
- a blog-style Devotions section of study notes that are generated and published automatically

Almost everything custom lives in these places:

- **The child theme** `astra-child`: page templates, the shared menu, styles, the Prayers post type.
- **Six custom plugins**: the Bible database and REST API, audio generation, AI tools, the reading tracker and the novenas tool.
- **Two upload folders** holding standalone scripts: `wp-content/uploads/prayer-library/` and `wp-content/uploads/crossrefs/`.

The theme does **not** use Astra's header or footer on custom pages. Each page template is a complete, standalone HTML document. The site menu is printed by one shared function, `bsn_render_nav()` (section 4).

---

## 2. Hosting and versions

- **Host:** AWS Lightsail instance running the Lightsail-packaged WordPress blueprint (not Bitnami).
- **WordPress:** 7.1.5. **PHP:** 8.3.
- **WordPress folder:** `/var/www/html`. `wp-config.php` sits one level above, in `/var/www`.
- **Server user:** `admin` (SSH). Files served by the web server are owned by `www-data`.
- **Web server:** not confirmed from the export (To confirm: `apachectl -v`).
- **Parent theme:** Astra 4.13.11 (an update to 4.14.3 was available). **Child theme:** `astra-child` 1.0.0, active.
- **CDN/cache:** code comments refer to Cloudflare caching the reader page (To confirm the Cloudflare setup, DNS and SSL). WP Super Cache is installed but inactive.
- **WP-CLI** is installed. Run commands from `/var/www/html` with `--allow-root`.
- **Comments** are disabled site-wide in the child theme's `functions.php`.

**Before changing anything, take a Lightsail snapshot** (instance page, Snapshots tab).

---

## 3. Plugins

**Custom (written for this site):**

| Plugin | Location | What it does |
|---|---|---|
| Bible Reader (`bible-study-notes` v1.1.0) | `plugins/bible-study-notes/` | Database tables, REST API (KJV/ASV/Apocrypha text), notes, highlights, progress, GitHub trigger |
| BSN Post Audio (v1.5) | `plugins/bsn-post-audio.php` | Generates an MP3 for each post |
| Scripture Cross-Reference Explainer (v1.0) | `plugins/scripture-crossref-ai.php` | REST endpoint that explains cross-references with OpenAI |
| Scripture Questions (v1.0) | `plugins/scripture-questions/` | Admin tool that drafts Bible Question pages with OpenAI |
| Scripture Reading Tracker (v1.1.0) | `plugins/scripture-reading-tracker/` | Private per-user Bible + Apocrypha reading tracker |
| Scripture Novenas (v1.0.0) | `plugins/scripture-novenas/` | `[scripture_novenas]` shortcode with eight public-domain novenas |

**Third-party, active:** Code Snippets (no snippets have been created), WP Mail SMTP, WPS Hide Login (the login page is not at `/wp-login.php`; the custom address is kept private and is not recorded here), WP Statistics.

**Third-party, inactive:** Query Monitor, WP Super Cache.

**Custom post types:** `bsn_prayer` (Prayers, from the theme) and `sl_question` (Bible Questions, from the Scripture Questions plugin).

---

## 4. The child theme (`astra-child`)

Folder: `wp-content/themes/astra-child/`

### functions.php

- `bsn_logo_icon()` outputs the open-book SVG logo used in the menu.
- `bsn_page_url_by_template($template_file)` finds the permalink of whichever page uses a given template. **Renaming or moving a template file breaks the links that depend on it.**
- **`bsn_render_nav($style)` prints the site menu.** `$style` is `'dark'` (white links, for pages with a dark banner) or `'light'` (dark links, for pale pages). See "The shared menu" below.
- Loads the Astra parent stylesheet.
- On every front-end page: enqueues `assets/nav.css` and `assets/nav.js` (menu styles and behaviour). The version number `2.0` in these enqueue calls is the cache-buster; raise it when you change either file.
- On the Bible Reader template only: enqueues Google Fonts, `assets/reader.css`, `assets/reader.js` and Alpine.js (loaded after reader.js on purpose; do not reorder). It passes `BibleReaderConfig` (REST base URL and nonce) to the script. **The version number on the `reader.js` enqueue is its cache-buster too: raise it whenever you edit `reader.js`** (To confirm the current value).
- On the Homepage, Prayer, Reading Order and About templates, and on the blog index, single posts and archives: enqueues `assets/homepage.css`. **A new template that needs the site's standard page styling must be added to this condition.**
- Registers the `bsn_prayer` post type and seeds five starter prayers once.
- Disables comments everywhere and removes comment menus.

### The shared menu

The menu is: About, **Start Here** (dropdown: Study Tools, Verse References, Bible Questions), Read, **Pray** (dropdown: Prayer Library), Devotions.

- **To change the menu, edit `bsn_render_nav()` in `functions.php`.** There is one copy, and every page that uses it updates at once.
- **Markup:** `header.bsn-nav` containing the logo, a menu button `.bsn-burger` and `nav.bsn-nav-links`. A dropdown is a `div.bsn-sub` holding the main link, a toggle button `.bsn-sub-toggle` and a `div.bsn-sub-menu` of sub-links.
- **Desktop and landscape tablet (wider than 760px):** a horizontal menu. Dropdowns open on mouse hover, or when the ▾ arrow is tapped on a touch screen.
- **Phone and portrait tablet (760px and narrower):** the logo text is hidden and the three-line button opens a vertical panel, with the sub-pages indented under their parent.
- **Styles:** `assets/nav.css`. **Behaviour:** `assets/nav.js` (toggles the `is-open` class and `aria-expanded`). Both are self-contained and loaded on every front-end page by `functions.php`.
- `'dark'` and `'light'` only change colours: `light` adds the class `bsn-nav--light` for pale pages.
- The old dropdown script `/wp-content/uploads/crossrefs/nav-dropdown.js` and the `bsn-dd` classes are no longer used. The file can be deleted once the site has been checked, and any leftover `.bsn-dd` rules in the Customizer's Additional CSS can be removed.
- The home page banner is pulled up under the menu with a negative top margin (`margin-top:-88px` on `.bsn-hero` in `homepage.css`). If the menu's height changes, check the home page for a gap above the banner.
- Backups from when the shared menu was introduced, on the server and outside the web folder: the original ten templates are in `/home/admin/nav-backup/`, and the earlier `functions.php` is `/home/admin/functions.php.before-menu-fix`.

**Templates that call `bsn_render_nav()`:** `home.php`, `single.php`, `archive.php`, `homepage.php`, `reading-order.php`, `studytools.php`, `verse-refs.php`, `prayer-library.php` (all `'dark'`), and `prayer.php`, `about.php` (`'light'`).

**Pages that do not use it:** the Bible Reader (its own app-style top bar), the private coverage page, pages on the default Astra template (they show Astra's header), and the Bible Questions pages, which come from the plugin's own templates (`plugins/scripture-questions/templates/common.php` has a logo-only header; in the function `sq_hero()` it can be switched to `<?php if (function_exists('bsn_render_nav')) bsn_render_nav('dark'); ?>` if wanted).

### Templates in the theme root

- `home.php`: the Posts page (Devotions), with its own search and category filtering (`?s=`, `?study_cat=`).
- `single.php`: individual study posts.
- `archive.php`: date, category, tag and author archives.

### Page templates (`page-templates/`)

- `homepage.php`: home page; daily verse and the explorer block.
- `bible-reader.php`: the Bible reader (Alpine.js app). **Contains the Bible version dropdown** (section 5).
- `prayer.php`: today's prayer.
- `reading-order.php`: curated reading path (hardcoded list in the file).
- `about.php`: About page (hardcoded text).
- `studytools.php`: Study Tools hero plus the page's own Custom HTML block.
- `verse-refs.php`: Verse References hero plus a Custom HTML block that loads a script.
- `prayer-library.php`: Prayer Library page (copy of `verse-refs.php` with its own heading).
- `coverage.php`: private Post Coverage page (admin only).
- `hompageNAVUpdate.php`: an older copy of the homepage template (see section 8).

### Assets

`assets/reader.js`, `reader.css`, `homepage.css`, `nav.css`, `nav.js`, plus backup copies (see section 8).

---

## 5. Custom plugins and tools in detail

### Bible Reader (`bible-study-notes`)

#### Database

Created on activation and kept in sync by a version check on every load (`BSN_DB_VERSION`, currently `1.4`, stored in the option `bsn_db_version`):

- `{prefix}study_notes`: one note per book, chapter and verse range. Columns: `book` (varchar 50), `chapter`, `verse_start`, `verse_end`, `reference`, `note`, timestamps. Unique on `(book, chapter, verse_start, verse_end)`.
- `{prefix}verse_highlights`: highlights per visitor. Keyed by `visitor_id`, `book_slug` (varchar 30), `chapter`, `verse`; `color` is one of `amber`, `sage`, `rose`. The plugin drops and recreates this table if it still has an old `user_id` column.
- `{prefix}chapter_progress`: chapters read per visitor, keyed by `visitor_id`, `book_slug`, `chapter`, with `last_viewed_at`.
- `{prefix}bible_verses` and `{prefix}bible_books`: the Bible text and book list. **These two are not created by the plugin.** They are built by a separate import script, `import-bible.php`, which was not in the export (To confirm where it lives). The plugin only reads them.

**`bible_verses` columns** (confirmed by `DESCRIBE`, 1 December 2026): `id` (bigint, auto-increment), `version` (varchar 10), `book_slug` (varchar 30), `chapter`, `verse`, `text`. There are indexes on `version` and `book_slug`; their exact definitions are not confirmed.

**`bible_books` columns known from queries:** `slug`, `name`, `book_order`, `testament`. Other columns, if any, are not confirmed (To confirm: `DESCRIBE` on `bible_books`).

**Contents as of 1 December 2026:**

| `version` | Books | Verses | Notes |
|---|---|---|---|
| `KJV` | 66 | 31,102 | Default version |
| `ASV` | 66 | 31,086 | Shares the 66 books and slugs with KJV |
| `APO` | 15 | 5,767 | Apocrypha |

`testament` is `OT` or `NT` for the 66 books and `APO` for Apocrypha books.

The 15 `APO` book slugs: `1-esdras`, `2-esdras`, `tobit`, `judith`, `esther` (this is the Additions to Esther; see the gotcha in section 8), `wisdom-of-solomon`, `ecclesiasticus`, `baruch`, `letter-of-jeremiah`, `prayer-of-azariah`, `susanna`, `bel-and-the-dragon`, `prayer-of-manasseh`, `1-maccabees`, `2-maccabees`.

**`book_order` is numbered per version, not globally.** The OT and NT run 1 to 66 and the Apocrypha run 1 to 15 (with a gap at 5, where the Additions to Esther belong). The `/books` endpoint sorts by this column and then keeps only the books that exist in the requested version, so each version's list comes out in its own order.

**Highlights, progress and notes are keyed by book slug, not by version.** KJV and ASV therefore share highlights and progress for the same book.

#### Visitor identity

Logged-in users are `u{ID}`; everyone else gets an anonymous cookie, `bsn_visitor_id`, created only when someone first highlights or records progress. This keeps the reader page cookie-free so Cloudflare can cache it. **Do not set cookies on page load.** (A comment in the plugin still says the cookie is set in `bible-reader.php` on page load. That comment is out of date; the code creates it lazily, inside the write endpoints.)

#### REST API

Base `/wp-json/bible-study/v1/`:

- `GET /notes?book=&chapter=`: notes for a chapter (public, never cached).
- `POST /notes`: create or replace a note (administrator only).
- `GET /books?version=KJV|ASV|APO|ALL`: the book list with chapter counts. For a named version it returns only books that have verses in that version. `version=ALL` returns every book across all versions; the reader uses this once at start-up so note cross-references to any book can become links. The default is `KJV`.
- `GET /chapter?book=<slug>&chapter=<n>&version=<code>`: every verse in the chapter, as `[{verse, text}]`. Returns 404 if that book, chapter and version combination has no verses. The default is `KJV`.
- `GET/POST /highlights`, `GET/POST /progress`, `GET /last-read`: per-visitor features (no login needed).
- `GET /progress-all`: every chapter the visitor has read, grouped by book (never cached). It feeds the reading tracker grid on the Study Tools page. This is separate from the private `[bible_tracker]` plugin below.
- `POST /trigger-note`: starts a GitHub Actions workflow that generates a study note (administrator only). It dispatches the workflow in `BSN_GITHUB_WORKFLOW_FILE` on branch `main` with two inputs, `reference` and `verse_text`.
- `GET/POST /coverage`: which chapters already have a published post, kept in the option `bsn_chapter_coverage` (administrator only).

#### How the reader front end handles versions (`reader.js` and `bible-reader.php`)

Line numbers are as of 1 December 2026 and will drift.

- **The dropdown** is in `page-templates/bible-reader.php`, lines 88 to 92: `<select x-model="version" @change="onVersionChange()">` with three options: `KJV`, `ASV`, `APO` (shown as "Apocrypha"). Adding a version means adding an option here.
- **Default and URL:** `version` starts as `KJV`. `updateUrl()` adds `?version=` to the address only when the version is not KJV, so reloads, bookmarks and Back/Forward keep the version. The `popstate` handler reads it back.
- **Book list:** `loadBooks()` fetches `/books?version=ALL` once into `allBooks`. **`booksForVersion(version)` then filters that list by `testament`:** APO shows books whose testament is `APO`; every other version shows books whose testament is not `APO`. This is the first place that is hardcoded to the three existing versions.
- **`versionForBook(slug)`** decides which version a link to a book should open in: an `APO` book opens in `APO`; anything else stays on ASV if you are reading ASV, otherwise KJV. This is the second hardcoded place. It is used when note cross-references become links.
- **`onVersionChange()`** re-slices the book picker. If the open book does not exist in the new version, it jumps to that version's first book and deliberately does not record that as reading progress.
- A grep of `reader.js` for `APO` and `KJV` found no other mentions between lines 207 and 605. The output was cut off after line 605 (To confirm: re-run the grep on the whole file).
- The reader's source text is verse-by-verse with no paragraph breaks, so any paragraph layout is done in the front end (comment near line 605).

#### Adding a new Bible version (procedure derived from the code)

This is the general procedure for a new version code, for example `ETH` (section 13). Take a snapshot first.

1. **Data.** Insert the verses into `bible_verses` with the new `version` code (max 10 characters), a `book_slug` (max 30 characters, lowercase letters, digits and hyphens), `chapter` and `verse`.
2. **Book list.** Insert one row per new book into `bible_books` with `slug`, `name`, a `book_order` (numbered within the new version) and a **new `testament` value** that is not `OT`, `NT` or `APO`.
3. **Dropdown.** Add an `<option>` to the `<select>` in `bible-reader.php`.
4. **`reader.js`.** Update `booksForVersion()` so the new version shows only its own books **and** the older versions hide them (otherwise the new books appear in the KJV and ASV pickers and fail to load). Update `versionForBook()` so links to the new books open in the new version.
5. **Cache.** Raise the version number on the `reader.js` enqueue in `functions.php`, hard-refresh, and clear the Cloudflare cache.
6. **Check:** the Reader in every version (book picker, a chapter, highlight, progress), the Verse References page (`crossref-tab.js` was not in the export and may read the full book list), and Bible Questions.

Note that slugs must be unique across the whole `bible_books` table, because the table has one row per slug regardless of version. A new book must never reuse an existing slug.

**Automation:** a GitHub Actions workflow publishes notes and posts back into WordPress through the REST API using an Application Password (Users > Profile > Application Passwords). The workflow files were not in the export (To confirm: repository name and workflow file names).

### BSN Post Audio

When a post is saved (published, draft or pending), it schedules a background WP-Cron job about 30 seconds later. The job sends the text to OpenAI text-to-speech (model `tts-1`, voice `onyx`, speed 0.85) and saves an MP3 named after the post slug. The audio URL is stored in post meta `_bsn_audio_url` and any error in `_bsn_audio_error`. Audio is generated once per post, so republishing does not trigger a second paid call. An admin menu page shows queue status and errors. If audio fails to save, check that the uploads folder is owned by `www-data`.

### Scripture Cross-Reference Explainer

Public endpoint `POST /wp-json/scripture/v1/explain`. It validates input (verse, text, up to 25 references), checks a cache (30 days), and applies a rate limit of 20 uncached requests per IP per hour before calling OpenAI. It is used by the Verse References page through `crossref-tab.js`.

### Scripture Questions

Adds the **Bible Questions** menu: post type `sl_question` (archive at `/questions/`) and topic taxonomy `sl_qtopic` (at `/question-topic/`). The constant `SQ_DIR` points at the plugin folder.

- **Admin tool:** Bible Questions > **Ask a Question** (administrators only; visitors cannot ask questions). The question must be 8 to 300 characters; optional guidance up to 400. It runs through the AJAX action `sq_generate` and creates a **draft** that you review and publish yourself. The same question cannot be asked twice (post meta `_sq_question`). Other post meta: `_sq_ai` (marks an AI draft) and `_sq_missing` (verses that could not be found).
- **AI call:** OpenAI chat completions, asked to return JSON (title, summary, sections, optional table, lessons, perspectives, takeaway, related references, topics). Model order: `SQ_MODEL`, then `SCE_MODEL`, then `gpt-4.1-mini`. Optional house style text in `SQ_STYLE_NOTES`. The key is `OPENAI_API_KEY` from `wp-config.php`.
- **Quotes are never typed by the AI.** It writes tokens such as `[[Matthew 21:33-35]]` (at most 6 verses per range, at most 6 tokens), and the plugin replaces each with the exact text from `bible_verses`. **This lookup is hardcoded to `version = 'KJV'`** (function `sq_verse_rows()`), and every quote is labelled "(KJV)". Plain references in the text become links to the Reader. If a token cannot be found, a yellow notice on the draft's edit screen lists it.
- **Book names:** the plugin builds its name-to-slug map from every row of `bible_books`, so books from any version can be recognised and linked.
- **Templates** (in `plugins/scripture-questions/templates/`, used through the `template_include` filter): `common.php` (shared fonts, styles and `sq_hero()`, which has a logo-only header), `archive.php` (search box, topic buttons: the six most-used topics, then a "More topics" button, up to 300 questions) and `single.php` (adds buttons to all questions and to Verse References, topic chips and a footer that says quotations are from the KJV and the page was drafted with AI assistance and reviewed).
- **Superseded copies:** `common_backup.php` and `archive_backup.php` in the same folder are older versions (the old archive shows every topic button and has no "More topics"). They are not used. Move them out of the web folder.

### Scripture Reading Tracker

Shortcode `[bible_tracker]`. Progress is stored per logged-in user in user meta `bibletracker_progress` (a list of text keys), through the REST route `/wp-json/bibletracker/v1/progress`, which only a logged-in user can read or write for themselves. The page holding the shortcode is set to Private. Logged-out visitors see a "please log in" line.

- The book list is **hardcoded in the plugin's JavaScript** in three sections: Old Testament, New Testament and Apocrypha. Its footer text reads "1,361 chapters across 80 books" and "Apocrypha follows the traditional (KJV) set". The database holds 66 + 15 = 81 books, so the tracker is probably missing the Additions to Esther (To confirm).
- It does not read the database, so **a new Bible version or new books will not appear in it** unless a section is added to that script.
- This is a different tracker from the grid on the Study Tools page, which reads `/bible-study/v1/progress-all`.

### Scripture Novenas

Shortcode `[scripture_novenas]` renders a self-contained app (its CSS and JS are printed in the footer only when the shortcode is on the page). No published page in the page export currently uses it (To confirm).

### Prayer Library (a page tool, not a plugin)

A browser-only app that lists prayer books with search, categories, favorites and a link to the full PDF. It has no database tables and no REST routes. Its files live in `wp-content/uploads/prayer-library/`, outside the theme and plugins, so theme updates do not touch them:

- `prayer-library.js`: draws the interface into `<div id="slPrayerLib"></div>`. Options on that div: `data-books` (comma-separated book ids, default `prayers`), `data-v` (data version), `data-theme` (light, dark or auto), `data-base` (folder path).
- `data/prayers.js`: the book's details and its entries (title, PDF page number, category, text).
- `covers/prayers.jpg` and `books/prayers.pdf`: the cover and the full prayer book.

The page (slug `prayer-library`) uses the `prayer-library.php` template and one Custom HTML block:

```html
<!-- wp:html -->
<style>
body #slPrayerLib{max-width:none !important;margin:0 24px 30px !important}
</style>
<div id="slPrayerLib"></div>
<script src="/wp-content/uploads/prayer-library/prayer-library.js?v=1"></script>
<!-- /wp:html -->
```

The style line makes the library full width; remove it to return to the default centred 820px layout. The block editor's visual view can hide a Custom HTML block, so use the **Code editor** (three dots, top right) to see everything. **Never add a second copy:** running the script twice shows every book twice.

**To add another book:** put `<id>.js` in `data/`, `<id>.jpg` in `covers/` and `<id>.pdf` in `books/`, add the id to `data-books` on the container div, and raise the `?v=` number on the script tag and the `data-v` value so browsers fetch the new files.

---

## 6. How each existing page works

| Page | ID | Template | Notes |
|---|---|---|---|
| Home | 12 | `homepage.php` | Daily verse (cached in a transient `bsn_votd_YYYY-MM-DD`) plus a Custom HTML explorer block, styled by `homepage.css` |
| Reader | 9 | `bible-reader.php` | The Alpine.js reader. No editable content |
| Pray | 14 | `prayer.php` | One prayer a day from the Prayers post type. Add prayers in wp-admin > Prayers |
| Devotions | 16 | default | Appears to be the Posts page, rendered by `home.php` (To confirm in Settings > Reading) |
| Study Tools | 191 | `studytools.php` | Hero in the template, content in the page's Custom HTML block |
| Reading Order | 71 | `reading-order.php` | The book list is a PHP array in the template. Edit the file to change it |
| Verse References | 781 | `verse-refs.php` | Custom HTML block loads `/wp-content/uploads/crossrefs/crossref-tab.js` (not in the export; To confirm) |
| About | 101 | `about.php` | Text is hardcoded in the template |
| Bible Reading Tracker | 203 (private) | `coverage.php` | Contains `[bible_tracker]` but uses the coverage template (To confirm this is intended) |
| Prayer Library | new | `prayer-library.php` | Custom HTML block loads the library (section 5) |
| Privacy Policy | 3 (draft) | default | Still the WordPress default text |

---

## 7. How to add a new page

**Option A: a normal content page.** Pages > Add New, write the content, publish. This uses Astra's default layout, so it shows Astra's header rather than the site menu. Fine for utility pages; it will look different from the rest of the site.

**Option B: a page that matches the site (recommended).**

1. **Snapshot first** (section 2).
2. **Copy a template** in `wp-content/themes/astra-child/page-templates/`:
   - Hero banner with editable content below: copy `verse-refs.php` (this is how the Prayer Library page was made). It carries its own inline CSS.
   - Simple text page on a pale background: copy `about.php`.
3. **Edit the copy:** change the `Template Name:` line at the top (this is the name shown in the page editor), the `<title>`, the heading text and the `body_class`. Leave the `bsn_render_nav('dark')` or `bsn_render_nav('light')` line in place, so the menu appears automatically.
4. **If the copy relies on `homepage.css`** (like `about.php`), add the new template to the condition in the `homepage.css` block of `functions.php`. If you skip this, the page appears unstyled. The menu itself is styled everywhere by `nav.css`.
5. **Create the page:** Pages > Add New, set Template to your new template in Page Attributes, add content, publish.
6. **Add it to the menu (optional):** edit `bsn_render_nav()` in `functions.php`, once. Build the URL the same way as the others, for example `get_page_by_path('my-slug')`, and add an `<a>` to the list, or inside an existing `bsn-sub-menu` to put it in a dropdown. Then test the menu on a phone as well as a desktop.
7. **Check the page** logged out and on mobile, after clearing any Cloudflare cache.

**A page that needs data or interactivity:** add a REST route or shortcode in a plugin (not the theme), and load scripts only on that template, following the pattern used for the reader in `functions.php`.

---

## 8. Gotchas and cleanup

- **Backup files in public folders.** The theme and plugin folders contain backup copies (for example `.bak` files for the main plugin, `reader.BFMoveNotePlane.js.bk`, `hompage_backup.css`, `archive_backup.php`, `common_backup.php`, a hidden `.reader.js`, and a `scripture-questions.zip` in the plugins folder). Move them out of the web root. Never edit one thinking it is live. The live files are the ones named in this guide.
- **Two templates named "Homepage".** `homepage.php` and `hompageNAVUpdate.php` both declare `Template Name: Homepage`. The Home page uses `homepage.php`. Rename or remove the other to avoid picking the wrong one.
- **Duplicate block on Verse References.** The page content contains the same `slVerseRefs` block twice (one loading `crossref-tab.js?v=2`, one `?v=4`). Remove the old one.
- **Privacy Policy** still contains the default text with `http://127.0.0.1` in it. Replace it before publishing.
- **Hidden Custom HTML blocks.** On pages built from a template plus one Custom HTML block (Study Tools, Verse References, Prayer Library), the block can be invisible in the visual editor. Open the Code editor before adding another, or the content will be duplicated.
- **Browser caching of scripts and data.** After changing `prayer-library.js`, its data files, `crossref-tab.js`, `nav.css`, `nav.js` or `reader.js`, raise the version number where the file is loaded (the `?v=` on a script tag, or the number in the enqueue calls in `functions.php`), or visitors keep seeing the old version.
- **Test the menu on a phone and a tablet after any change.** It has two layouts, and a problem often shows on only one.
- **Secrets live outside the code.** API keys and GitHub credentials are defined in `wp-config.php`, not in plugin files. Keep it that way. Never commit or share `wp-config.php`.
- **Template renames break links** because URLs are resolved from template file names.
- **Cloudflare caching:** pages must not send cookies on load or they will stop being cached.
- **Updates:** update Astra on a snapshot copy first, since the child theme depends on it. Several plugins have auto-update turned off on purpose, and the custom ones have no update source.
- **Bible text tables** are not rebuilt by WordPress. If the database is restored without them, the reader and the home page verse break.
- **Additions to Esther are invisible in the Apocrypha picker.** Their 15th `APO` book is stored under the slug `esther`, the same slug as canonical Esther (testament `OT`). The reader's `booksForVersion()` keeps only books whose testament is `APO` when `APO` is selected, so these verses exist in the database but cannot be reached from the picker. A fix would give them their own slug (for example `additions-to-esther`, testament `APO`, `book_order` 5) in `bible_books` and move the `APO` verses to it. Take a snapshot first and check `DESCRIBE` on `bible_books` (To confirm: whether anything else refers to `APO` + `esther`).
- **Version handling is hardcoded in `reader.js` and `bible-reader.php`.** `booksForVersion()`, `versionForBook()` and the dropdown must be edited by hand whenever a Bible version is added (procedure in section 5). `book_order` restarts for each version, which is intentional.
- **Slugs are global.** `bible_books` has one row per slug, so a new book must never reuse an existing slug (the Additions to Esther problem above is an example of what goes wrong).
- **Bible Questions only quote the KJV.** `sq_verse_rows()` is hardcoded to `version = 'KJV'`.
- **The Reading Tracker plugin has its own hardcoded book list** (80 books) that does not read the database.
- **Out-of-date comments.** The Reader plugin has a comment saying the visitor cookie is set in `bible-reader.php` on page load; the cookie is now created only when a visitor highlights or records progress.

---

## 9. Configuration reference (names only, no values)

Defined in `wp-config.php`:

- `OPENAI_API_KEY`: cross-reference explainer and Scripture Questions.
- `BSN_OPENAI_API_KEY` (or the environment variable `OPENAI_API_KEY`): post audio.
- `SCE_MODEL`, `SQ_MODEL`, `SQ_STYLE_NOTES`: optional model and style settings.
- `BSN_GITHUB_TOKEN`, `BSN_GITHUB_OWNER`, `BSN_GITHUB_REPO`, `BSN_GITHUB_WORKFLOW_FILE`: used by `/trigger-note`.

Stored in the database: options `bsn_db_version`, `bsn_prayers_seeded`, `bsn_chapter_coverage`; user meta `bibletracker_progress`; post meta `_bsn_audio_url`, `_bsn_audio_error`, `_sq_question`, `_sq_ai`, `_sq_missing`; transients for the daily verse, cross-reference cache and rate limits.

---

## 10. How to update the site

All custom code lives in the child theme, the six custom plugins, and the two upload folders. Everything else is stock WordPress and can be updated the normal way.

### Before any change

1. Take a Lightsail snapshot.
2. Copy any file you are about to edit to your home folder, not the web folder: `cp file.php ~/file.php.orig`. Do not leave `.bak` files inside the web root.
3. Edit over SSH with `sudo nano <file>` or over SFTP. Keep the owner and permissions the same: `sudo chown --reference=<other file in the folder> <new file>`.
4. For PHP files, run `php -l <file>` first. It reports a syntax error before it can take the site down.
5. When scripting edits with `sudo python3`, use full paths such as `/home/admin/...`. Under `sudo`, `~` means `/root`.

### Where to change what

- **A new page:** section 7.
- **The menu:** `bsn_render_nav()` in `functions.php`.
- **Daily prayers:** wp-admin > Prayers.
- **Study posts and notes:** created automatically through GitHub and the REST API; fix individual posts in wp-admin > Posts.
- **Bible Questions:** wp-admin > Bible Questions > Ask a Question. Their page layout is in `plugins/scripture-questions/templates/`.
- **Bible text and versions:** the `bible_verses` and `bible_books` tables, the dropdown in `bible-reader.php` and the version functions in `reader.js` (section 5).
- **Prayer Library content:** `uploads/prayer-library/data/<book>.js` (section 5).
- **Reading Order list and About text:** the PHP file of that template.
- **Styles:** `assets/nav.css` and `assets/nav.js` (menu), `assets/homepage.css`, `assets/reader.css`, and the inline CSS inside `studytools.php` and `verse-refs.php`.
- **Plugin behaviour:** the plugin's own folder under `wp-content/plugins/`.

### Updating WordPress, plugins and Astra

Run from `/var/www/html`, after a snapshot:

```bash
wp core update --allow-root
wp plugin update wp-mail-smtp wp-statistics wps-hide-login code-snippets --allow-root
wp theme update astra --allow-root
```

The custom plugins have no update source, so **never run `wp plugin update --all`**. Astra is the parent of the child theme, so test the front page, Reader and a post right after updating it.

### After a change

- Hard refresh in the browser, and clear the Cloudflare cache if it is in use.
- Raise the `?v=` number on any script or data file you changed.
- Check logged out: Home (dropdown menus open, and the menu button works on a phone), Reader (a chapter loads in each Bible version), Pray, Prayer Library, Verse References, a Devotions post and a Bible Question.
- Confirm the hidden login address still works.

### Useful commands

```bash
cd /var/www/html
wp core version --allow-root
wp plugin list --fields=name,status,version,file --allow-root
wp theme list --allow-root
wp post-type list --allow-root
wp post list --post_type=page --fields=ID,post_title,post_name,post_status --allow-root
php -v
```

Checking the Bible tables (the table prefix is `wp_` unless `wp db prefix` says otherwise):

```bash
P=$(wp db prefix --allow-root --path=/var/www/html)
wp db query "SELECT version, COUNT(DISTINCT book_slug) books, COUNT(*) verses FROM ${P}bible_verses GROUP BY version" --allow-root --path=/var/www/html
wp db query "DESCRIBE ${P}bible_verses" --allow-root --path=/var/www/html
wp db query "SELECT slug,name,book_order,testament FROM ${P}bible_books ORDER BY book_order" --allow-root --path=/var/www/html
```

### Backing up and rolling back

- **Whole server:** a Lightsail snapshot. Restore by creating a new instance from the snapshot, then moving the static IP to it.
- **One file:** copy back the `.orig` copy from your home folder.
- **Database:** `wp db export ~/site-$(date +%F).sql --allow-root`, then download it and keep it off the server. It contains visitor and account data, so store it privately.
- Snapshot schedule: To confirm.

---

## 11. Handoff checklist for a new developer

**Access the owner needs to arrange (never write these in this document):**

- A named WordPress administrator account for the developer, not a shared login.
- SSH or Lightsail console access to the instance.
- The GitHub repository that generates and publishes study notes.
- Cloudflare and the domain's DNS, if used.
- The OpenAI account behind the keys in `wp-config.php`, and the SMTP provider behind WP Mail SMTP.

**First day:**

1. Read sections 1 to 5, then open `functions.php`, `homepage.php`, `bible-study-notes.php` and `assets/reader.js`.
2. Run the commands in "Useful commands" to confirm this guide matches the live site.
3. Add a test page using section 7 on a snapshot copy, not the live site.

**Cleanup worth doing first:**

1. Move the backup and zip files out of the web folders (section 8).
2. Remove the duplicate `Homepage` template and the duplicate block on Verse References.
3. Replace the Privacy Policy text and publish it.
4. Decide whether the tracker page should use the `coverage.php` template.
5. Decide whether to fix the Additions to Esther slug (section 8).
6. Fill in every "To confirm" item in this guide and in the list below.

---

## 12. Items to fill in

These were not available in the export. Add them before handing this guide over:

- Location and contents of `import-bible.php` and `crossref-tab.js`.
- `DESCRIBE` output for `bible_books` (extra columns, indexes), and the index definitions on `bible_verses`.
- The current version number on the `reader.js` enqueue in `functions.php`.
- Whether `reader.js` has any version-specific code after line 605 (re-run the grep from section 5 on the whole file).
- GitHub repository and workflow file names for note and post generation.
- DNS provider, Cloudflare settings, SSL method and Lightsail static IP.
- Backup and snapshot schedule.
- Where the credentials are kept and who has access (do not write them in this document).

---

## 13. Planned work: the Ethiopian canon (`ETH`) in the Reader

**Status: planned, not built.** Nothing in this section has been run on the live site. No book text files exist yet.

### Goal

Add an entry to the Reader's version dropdown, next to KJV, ASV and Apocrypha, that opens the books of the Ethiopian Orthodox Tewahedo canon that the site does not already offer, so visitors can read them in the same Reader (with notes, highlights and progress).

### Which books

The Ethiopian canon is usually given as 81 books (46 Old Testament, 35 New Testament). The lists differ between sources, so confirm the final list against a source the owner trusts. The books **not in the 66-book KJV and not already in the site's `APO` version** are:

- Old Testament side: 1 Enoch, Jubilees, 1 Meqabyan, 2 Meqabyan, 3 Meqabyan, Ezra Sutuel (a form of 4 Ezra), 4 Baruch, Psalm 151, and (broader canon only) Josippon.
- New Testament side (the broader canon's church-order writings): Sinodos, Book of the Covenant, Clement, Didascalia.

Already in `APO` and therefore not repeated: 1 and 2 Esdras, Tobit, Judith, Wisdom of Solomon, Sirach, Baruch, Letter of Jeremiah, Prayer of Azariah, Susanna, Bel and the Dragon, Prayer of Manasseh, the Additions to Esther. The Maccabees are in `APO` but are not part of the Ethiopian canon, which has the Meqabyan books instead (these are different texts despite the similar name).

### Design decision

Store the new books in the existing tables as a new version, `ETH`, with a new `testament` value `ETH`, following the procedure in section 5. This gives highlights, notes, progress and cross-reference links without new tables or new REST routes.

### Text sources (open decision)

- The GitHub repository `cpradmin/ethiopian-bible` was considered. Its README (the repository itself could not be opened automatically) describes **Ge'ez text with Latin transliteration**, with English at only about 3.3% and labelled as a comparison layer. Its licence is CC BY-NC-SA 4.0 (non-commercial, share-alike), and the source Ge'ez text comes from Beta Masaheft, which has its own terms. The README's own counts disagree (84, 81 and 91 books in different places). It is not a ready source of readable English.
- Readable English therefore needs **public-domain translations**, to be chosen and verified before use. Candidates to check: R.H. Charles (1917) or Richard Laurence (1821) for 1 Enoch, Charles (1902) for Jubilees, Brenton's Septuagint for Psalm 151, and G. Horner (1904) for the church-order texts. A good public-domain English translation of the Meqabyan books has not been identified.
- If the site is ever monetised (ads, donations, sales), check licences again.

### Draft tools prepared (not deployed)

Two scripts were written and tested only against a mock database and sample files, never on the live site:

- **`import-eth.php`** (run with `wp eval-file`): reads one JSON file per book from a data folder (default `/home/admin/eth-data`, override with the `ETH_DIR` environment variable) and writes the `bible_books` and `bible_verses` rows. `ETH_DRY=1` checks everything and writes nothing. It replaces only `ETH` rows, refuses to run if a slug already belongs to another version, uses a transaction and checks the row count afterwards. It stops if `bible_books` has required columns it does not fill.
- **`patch-eth-reader.py`**: adds the `ETH` option to `bible-reader.php` and updates `booksForVersion()` and `versionForBook()` in `reader.js`. `--check` shows the change without making it; it makes backups, matches each edit exactly once, and does nothing if run twice.

Data file format expected by `import-eth.php` (one file per book):

```json
{
  "slug": "1-enoch",
  "name": "1 Enoch",
  "order": 1,
  "chapters": [
    { "c": 1, "verses": ["Text of verse 1", "Text of verse 2"] }
  ]
}
```

The verse number is the position in the list. Chapters must run 1, 2, 3 in order. The slug uses lowercase letters, digits and hyphens, at most 30 characters.

### Status checklist

| Step | Status |
|---|---|
| Find where the dropdown and version logic live | Done (section 5) |
| Confirm table structure | Mostly done (`bible_books` extra columns to confirm) |
| Final list of books | To decide |
| English source for each book | To decide |
| JSON files for each book | Not started |
| Import tool | Drafted, not run on the live site |
| Reader patch | Drafted, not run on the live site |
| Test with a throwaway book, then real books | Not started |
| Check Verse References, Questions and Tracker afterwards | Not started |
| Optional: fix Additions to Esther slug | Not started |
