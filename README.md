# My Workspace

An offline-first personal notes app. Notes live in your browser, the app installs
as a PWA, and the static build can be hosted on the AWS free tier.

The interface is a Google Material 3-styled masonry board with Roboto
typography, tonal surfaces and a tag dock at the bottom, plus a rich-text editor
built on Lexical.

## Features

- **Rich notes** — headings, paragraphs, quotes, bold/italic/underline/strike,
  inline code, bulleted/numbered/check lists, links, code blocks with syntax
  highlighting, and images.
- **Images** — upload, paste, or drag and drop. Images are downscaled and
  compressed to WebP/JPEG data URLs, then embedded in the note so a note is
  fully self-contained. Open an image to zoom and pan it in the viewer, or
  annotate it in place: draw with a brush, add text, then save the flattened
  copy back into the note. When a note contains several images, the viewer has
  previous/next controls (and arrow-key navigation) with an image counter;
  clicking an image on the board only opens the viewer, not the note editor.
- **Automatic image tags** — new photo and pasted-image notes, plus images
  inserted while editing, are recognized on-device with a bundled MobileNet
  model. Confident detections are added as tags (for example `dog`, `pizza`,
  or `laptop`) and merged with any tags already on the note. Recognition runs
  in the browser with no upload, works offline once the app is installed, and
  adds at most a few specific tags; edit or remove them like any other tag.
- **Quick capture** — the **+** button in the header opens a menu with **New
  note**, **New checklist**, and **Photo note**. Photo note takes a picture
  right away (phones open the rear camera; desktops and devices without a
  camera fall back to choosing an image). You can also paste text, a link, or
  an image anywhere on the board to create a note. The empty board offers the
  same **New note** and **New checklist** actions. Generic camera filenames
  such as `image.jpg` become a **Photo** note. New cards — pasted,
  photographed, checklists, or started with **New note** — are briefly
  highlighted and scrolled into view when you return to the board, so it is
  easy to find. A pasted link becomes a `link` note and its preview is
  built automatically: the page title, description, site name and banner are
  read once and saved with the note. Tagging any note `link` does the same for
  every URL it contains, so all of its links keep their previews on the board
  and in the editor, offline. Each preview is a block inside the note itself,
  like the recipe template, so it stays where the note content is instead of
  appearing as a separate card around it. When a page has no Open Graph image,
  a screenshot is used as the banner automatically. Use the edit button on a
  preview block to change its text, paste an image URL, upload an image, or
  capture a fresh page screenshot; the **Link preview** button in the editor
  adds a block for any newer URL that does not have one yet. Opening the
  preview opens the URL and locally records when you use it, so frequently used
  links can be suggested at their usual day and time. Metadata is read from the
  page when it allows a cross-origin read, otherwise from the
  [Microlink](https://microlink.io) metadata API. Removing the `link` tag keeps
  the preview blocks already in the note, just like the recipe template stays
  when the recipe tag is removed.
- **Editing** — changes autosave after a short pause. The editor header has an
  explicit **Save** button that saves immediately and returns to the board;
  `Ctrl/Cmd + S` saves in place and confirms it. The back button also saves any
  pending change before returning. Rich notes use the Lexical toolbar, which
  keeps the main formatting controls (block style, bold/italic, lists,
  checklist, links and images) on screen and wraps instead of scrolling
  sideways on small screens. Notes opened for editing show the delete button
  and Mark as done action; while a new note is still being created those
  actions stay hidden until it has been saved and reopened.
- **Tags** — add as many tags as you like per note. On the board, each card
  takes a tonal background from its first tag, while pinned notes keep the
  same tag background plus their primary border and elevation. The board filters by several
  tags at once (match all or any) and shows live counts per tag. The tag dock at
  the bottom shows up to two wrapped rows of tags on every screen size, ordered
  by how many notes use each one, with pinned favourite tags kept at the front
  in pin order. When even two rows overflow, the **Tags (n)** button expands
  the dock into a scrollable wrapped list so every tag is visible at once.
  Selected tags
  live in the URL (`?tag=movie&tag=important`, plus `match=any` for either-or),
  so a filtered board can be bookmarked or shared and survives opening a note.
- **Dates and calendar** — add a date with the dashed **Date** chip on any card
  or **Add date** in the editor. A date becomes a normal tag in one of these
  formats: `2026-11-02` (all day), `2026-11-02t17:00` (with a time), or a
  period such as `2026-11-02..2026-11-05` and
  `2026-11-02t09:00..2026-11-02t11:00`. Use the **Period** switch in the date
  dialog to enter a start and end. Periods appear on every day they cover;
  timed periods show the start time on the first day, the end time on the last
  day, and “Ongoing” in between. Tags are matched case-insensitively, so
  existing tags such as `2026-11-02T17:00` work too. In the editor, click an
  existing date tag to change its date, add a time, or turn it into a period;
  the tag is updated in place instead of being removed and re-added. The
  calendar button in the header opens a month view; each day lists its
  dated note names in blue (green once done), alongside holiday names in
  amber. Times are shown before the name, and a day with more notes than fit
  ends with a `+N` (or `+N more` on wide screens) that opens the full day.
  Clicking a day lists everything on it, lets you open a note, or start a new
  note already tagged with that day. Done notes stay visible on the calendar
  with a check mark. Weekends are shaded in
  blue, and public holidays are labelled in amber for the browser's region
  (US, UK, Canada or Australia, with US as the fallback); holiday dates are
  computed locally with no network request. Notes opened from the
  calendar return there when you go back or save. A note with no title or body
  is discarded instead of being saved, so opening a day and changing your mind
  does not leave a blank card behind.
- **Movie info** — add the `movie` tag to a note and the app offers to fill it
  with the poster, IMDb rating, year, runtime, genre, director, cast, and a short
  plot. Search uses OMDb through this app's server-side proxy, so the OMDb API
  key is configured on the server and never sent to the browser. Posters are
  downloaded and embedded as data URLs, so the note stays self-contained and
  keeps working offline afterwards. Once watched, **Mark as seen** moves the
  note to Done without deleting it.
- **Recipes** — add the `recipe` tag to a new, empty note and it is filled with
  a servings/time line and Photo, Ingredients, Steps, and Tips sections.
  Ingredients are a checklist and steps are a numbered list, so the existing
  checklist tools work right away. Section names are compact labels on the
  board card, keeping the note title the largest line. The template is only
  added when the note has no content yet, so a tag added to a note you already
  wrote never overwrites it. Recipes are reusable, so their
  card action is **Mark as cooked** instead of done. Cooking marks the recipe
  for the rest of the local day: it moves to the end of the board while marked,
  then the mark clears automatically after the day and the note returns to its
  normal place. The last cooked date is still remembered locally so suggestions
  can say “Not cooked in 5 weeks”. Use the `x` on the cooked chip to clear the
  history early, or remove the `recipe` tag and it is cleared automatically.
- **Done / seen** — use the check button in each card's top-right corner (or the
  eye on a movie note) to mark it done. This button stays visible all the time.
  The note gets the `done` tag and disappears from the
  board, but is not deleted. The archive button in the header opens the Done
  view, where every done note can be read, edited, or restored to the board.
  Done notes keep their content, other tags, and pin state; `done` is a system
  tag and is not offered as a normal tag filter or suggestion. Any note that
  already has the `done` tag is treated the same way, except recipes, which
  always use the cooked action and stay on the board. While a brand-new note is
  being created, the plain **Mark as done** and **Delete** actions are hidden
  until the note is saved and reopened, so an empty note cannot be filed away
  or deleted by mistake; recipe and movie notes keep their Mark as cooked /
  seen action.
- **Coming up** — the bell in the header lists notes with dates that are still
  ahead, grouped into today, tomorrow, the next seven days, and later, and shows
  a count for the next seven days. Notes happening today or tomorrow also appear
  in a **Coming up** strip above the board, and their date chips are highlighted
  on the cards. Clicking a card in the strip jumps to the note on the board;
  open it from there to edit. With browser reminders on, a
  notification arrives the evening before, the morning of, and 30 minutes
  before a timed note, while the app is open. When a timed note reaches its
  date and time it is not completed immediately: you get another notification
  plus an in-app “Mark it as done?” prompt with **Mark done** and **Later**
  actions. Clicking a reminder notification opens the board, scrolls to the
  note and highlights it. The note is only moved to Done automatically at the
  start of the next day. Notes written about a date that had already passed are
  left alone.
- **Alarms** — add the `alarm` tag to a note that has a date with a time (for
  example `2026-11-02t17:00`) and it rings at that moment: a repeating two-tone
  sound plus an alarm dialog showing the note title, with **Open note** and
  **Stop**. A date-only alarm rings at 09:00. Each alarm rings once; opening the
  app up to ten minutes late still rings it, but a closed app cannot wake up.
  Browsers only allow sound after a tap or key press, so the first interaction
  unlocks the alarm audio. Alarm notes otherwise behave like dated notes: they
  appear in **Coming up** and are only moved to Done the next day.
- **On-device suggestions** — a tiny local model learns from the notes you
  write and the notes you open or edit most. It turns every note into a TF-IDF
  vector, blends in tag affinities and a recency-weighted “recent interests”
  vector, and runs entirely in the browser. It also learns *when* you tend to
  need each kind of note from bounded weekday/hour buckets: recipes on a quiet
  afternoon, movies on Friday evening, work notes on weekday mornings. Saved
  links are learned separately: every time you open one from its preview card,
  its weekday/hour click rhythm is recorded, and a link that you reliably use
  at the current time is boosted with a “You usually click this · …” reason.
  Notes are resurfaced when they have gone unused longer than their own rhythm, or
  when their shelf is active but that particular note has been sitting for
  weeks. Recipes use their last cooked date instead, so a dish you have not made
  recently can come back even while the recipe note itself stays on the board.
  Two places use it:
  - **Suggested tags in the editor** learns which tags you add together: pick
    one tag and it surfaces the others that usually travel with it (or, on a
    fresh note, tags that match the words you typed). Suggestions are plain
    chips — nothing is inserted until you click one.
  - **For you on the board** shares one compact highlight area with *Coming
    up*. Date cards lead; suggestion cards follow with a short “why now”
    reason such as “Movie time · Friday evenings” or “Due again · not used in
    5 weeks”. Suggestions wrap into two rows, and **More suggestions** reveals
    another two rows instead of scrolling sideways. Excerpts, tags and extra
    context live in tooltips so the board stays clear. Click a suggestion to
    jump to and highlight its card on the board, pin it to prioritize it, or
    dismiss it for a while. Jumps always land at the top of the note, even
    when images finish loading above it, and a floating arrow button returns
    to the top of a long board. The suggestions stay quiet until there are a
    couple of local signals to learn from.
  The model data is stored in IndexedDB and can be switched off or forgotten in
  Settings without touching your notes. No note text or learning data leaves the
  browser; there is no external AI service.
- **Search** — searches titles, note text, and tags, ignoring case and accents.
  Matches are highlighted in place across the card title, note body, link
  preview and tags as you type, without changing the note content.
- **Board** — masonry layout that shows every note in full. The done/seen button
  stays visible in each card's top-right corner; hover a card for edit, copy
  content, delete, and pin. Checklists can be ticked right on the board. A note that contains only a checklist gets an inline add-item row, and
  any card with ticked items offers **Uncheck all**; both sit directly under the
  checklist. Tags can be added and
  removed inline: use the dashed **Add tag** chip
  for a quick suggestion-backed input, or the `x` on a tag to remove it. Click
  an image on a card to open it enlarged, or use the expand button in the
  top-right of a code block; the code view has a copy button. Drag the grip at
  the top-left of a card to reorder it; the order is saved, and moving a note
  above the pinned notes pins it automatically.
- **Checklists** — create a checklist from **+ → New checklist** to open the
  dedicated checklist-only editor, with roomier touch targets for ticking and
  editing items, a one-line add row, drag handles, move up/down buttons (or
  `Alt + ↑`/`↓` while editing), delete controls, and live progress. Checklist
  items can also be ticked right on the board, and any note whose body is only
  a checklist opens in the roomier editor automatically; mixed notes keep the
  full rich-text editor. Checked items always drop below unchecked ones, and
  when every item is checked the app offers to mark the note as done (or as
  cooked for a recipe).
- **Automatic content tags** — notes are tagged by what they contain:
  `checklist` is added to notes with a checklist and `image` to notes with an
  embedded image, then kept in sync as the body changes. Existing notes get the
  tags once on upgrade, so filtering by `checklist` or `image` finds them right
  away. Empty notes that only carry these automatic tags are still cleaned up
  when you back out without adding content.
  Reordering is available while the full board is visible (no search or tag
  filter). Pinned notes stay on top and get a light tonal accent surface, accent
  border and a deeper shadow; the rest stay flat. Notes with an event happening today
  are lifted above even pinned notes for that day, ordered by start time, so
  the day's schedule comes first; their drag handle is hidden until the day
  ends. Tomorrow's events do not jump the queue.
- **Offline** — the app shell and every static asset are precached by a service
  worker. Notes are stored in IndexedDB, so creating, editing, and reading notes
  works with no network at all.
- **Backup** — export every note (including embedded images) to a JSON file and
  import it again from Settings. Import merges by note id.
- **Themes** — dark, light, or follow the system preference.
- **Installable** — add to the home screen / desktop from the browser. Updates
  are offered in-app instead of reloading underneath you.
- **Share to Workspace (Android)** — once installed, Workspace appears in the
  Android share sheet. Share a link to create a `link` note with its preview,
  or share text to create a text note.

## Stack

| Layer | Choice |
| --- | --- |
| UI | React 19 + TypeScript, Material UI v7 with a Material 3 theme |
| Editor | Lexical 0.38 with lists, check lists, links, code, images, plus a dedicated checklist-only editor |
| Storage | Dexie 4 over IndexedDB |
| Suggestions | On-device TF-IDF + interaction + weekday/hour rhythms (no external service) |
| Image recognition | On-device TensorFlow.js MobileNet v2 (bundled; Apache-2.0) |
| Build | Vite 6 |
| Offline | `vite-plugin-pwa` / Workbox |
| Routing | React Router `HashRouter` (no server rewrites required) |
| Movie lookup | Server-side OMDb proxy (local Node server / AWS Lambda) |
| Hosting | Private S3 + CloudFront with Origin Access Control |

## Local development

Requirements: Node.js 20+ and npm.

```bash
npm install
cp .env.example .env.local   # then set OMDB_API_KEY
npm run dev          # http://localhost:5173
```

`npm run dev` starts Vite and the local movie API proxy together. The proxy
reads `OMDB_API_KEY` from `.env.local`; it never reaches the browser. Use
`npm run dev:web` or `npm run dev:api` to run only one half.

Other scripts:

```bash
npm run typecheck    # TypeScript, no emit
npm run build        # typecheck + production build into dist/
npm run preview      # serve dist/ at http://localhost:4173
npm run icons        # regenerate the PNG app icons
npm run deploy       # build + deploy to AWS (see below)
```

Use **Settings → Load sample notes** on an empty board to see example content.

## Data, privacy, and backups

- Notes are stored only in this browser profile, in the `my-workspace` IndexedDB
  database. Image recognition runs locally in the page with the bundled model;
  photos are never uploaded for tagging. Link preview metadata is fetched from
  the page when it allows a cross-origin read, otherwise from the
  [Microlink](https://microlink.io) metadata API. The optional movie lookup
  sends the title you search to this app's `/api/movies` endpoint, which adds
  the server-side OMDb key and forwards it to OMDb; the poster is downloaded
  from Amazon's image host. The OMDb key is never included in the static build,
  local storage, or any browser response.
- There is no account and no sync between devices. Use **Settings → Export** to
  move notes between browsers or keep a backup.
- Clearing site data, using a private window, or resetting the browser profile
  removes the notes. Export regularly if the notes matter.
- Images are embedded in the note JSON, so large photo collections make the
  database and backup files large. Uploads are resized to a maximum edge of
  1600 px and compressed (WebP, falling back to JPEG), or kept as-is when the
  original is already smaller; files over 25 MB are rejected.
- The app asks the browser for persistent storage, but the browser may still
  evict data under storage pressure. Exports are the reliable backup.

## Offline behaviour

The production build registers a Workbox service worker that precaches the app
shell, including the image recognition model, so automatic image tags work
offline too. On the first online visit the app becomes available offline; later
visits load from the cache even when the network is down.

When a new deployment is detected, a snackbar offers **Reload**. The old version
keeps working until you accept the update. The app also checks for updates when
it returns to the foreground. If an update ever gets stuck, **Settings → Reload
app** drops the cached app shell and fetches the latest version; notes in
IndexedDB are untouched.

Movie lookup and link preview metadata need a connection. Once movie info is
added the poster is embedded in the note. A link preview stores its text and
image URL locally, but the banner (including the automatic screenshot used when
a page has no image) still needs a connection to load. Static-only builds
(GitHub Pages) disable movie lookup entirely; see
[Deploy to GitHub Pages](#deploy-to-github-pages-static-only).

The service worker is only active in a production build (`npm run build` +
`npm run preview` or a deployed site), not in `npm run dev`.

## Sharing from other apps (Android)

Install the app from Chrome (**⋮ → Install app**, or **Add to Home screen**).
After the first launch, **Workspace** shows up in the Android share sheet for
links and text. Sharing a link creates a `link` note and builds its previews
automatically; sharing text creates a text note. The share parameters are consumed and
removed from the address bar, so reloading the app never creates the note twice.

This uses the [Web Share Target API](https://developer.mozilla.org/docs/Web/Manifest/share_target),
which Chrome on Android supports for installed PWAs. Safari on iOS does not, so
there is no share-sheet entry there — copy the content and paste it on the board
instead. Image files are not accepted through the share sheet; pasting them
still works.

## Deploy to AWS (free tier)

The included template creates:

- a private S3 bucket with public access blocked and AES-256 encryption;
- a CloudFront distribution using Origin Access Control (no public bucket, no
  legacy origin access identity);
- a cache policy and a response headers policy (HSTS, CSP, frame denial,
  referrer policy, content-type protection);
- a Lambda function URL and an `/api/*` CloudFront behavior for the movie
  lookup proxy, with the OMDb key stored only in the Lambda environment;
- SPA error handling that serves `index.html` for 403/404 responses.

The static app and movie API fit comfortably inside the AWS free tier for
typical personal use. Notes never go to AWS; only movie searches reach the
proxy.

### Prerequisites

1. AWS CLI v2 installed and authenticated (`aws sts get-caller-identity`).
2. Permission to manage CloudFormation, S3, CloudFront, Lambda, IAM, and
   CloudFront policies in the target account.
3. Node.js 20+.
4. An OMDb API key for movie lookup. Put it in `.env.local` as
   `OMDB_API_KEY=…`; the deploy script reads that file. Without a key the app
   deploys normally but movie lookup returns “not configured”.

### Deploy

```bash
cp .env.example .env.local   # set OMDB_API_KEY
npm run deploy
# or
./scripts/deploy.sh --stack my-workspace --region us-east-1
```

The script builds the app, renders the movie proxy into the stack template,
creates or updates the stack, uploads files with long-lived caching for hashed
assets and no-cache headers for `index.html`, `sw.js`, and the web manifest,
then invalidates CloudFront. It prints the public `https://….cloudfront.net`
URL and the movie API endpoint at the end.

The deploy script generates a random shared secret and configures CloudFront to
send it to the Lambda function URL. The browser cannot call the function URL
directly without that secret, and the OMDb key never leaves the Lambda
environment.

Useful flags:

```bash
./scripts/deploy.sh --skip-build          # reuse the existing dist/
./scripts/deploy.sh --price-class PriceClass_100
STACK_NAME=notes AWS_REGION=eu-west-1 ./scripts/deploy.sh
OMDB_API_KEY=… MOVIE_ORIGIN_SECRET=… ./scripts/deploy.sh
```

### Movie lookup API

The app calls `GET /api/movies?query=Inception` for search and
`GET /api/movies?id=tt1375666` for details. `server/movies.cjs` is the whole
proxy: it validates the request, adds the server-side key, calls OMDb, and
returns normalized JSON. The same file runs locally and inside Lambda.

The Lambda receives `OMDB_API_KEY` and `MOVIE_ORIGIN_SECRET` as environment
variables. CloudFront forwards `/api/*` without caching and adds the secret
header; requests that bypass CloudFront are rejected.

### Custom domain

The template uses the default CloudFront certificate. For a custom domain, add
an ACM certificate in `us-east-1`, set `Aliases` and `ViewerCertificate` on the
distribution, and point Route 53 (or your DNS provider) at the distribution.
ACM public certificates are free; a Route 53 hosted zone is not.

### Costs to watch

- CloudFront's free tier (1 TB transfer and 10 million requests per month) lasts
  12 months from account creation; after that it is pay-as-you-go. The
  Lambda-only deployment below avoids CloudFront entirely.
- S3 storage for the static build is a few megabytes. Note data is not uploaded.
- Lambda and function URLs have a monthly free tier; a personal notes app will
  not approach it. Movie searches are the only invocations.
- The first 1,000 invalidation paths per month are free; the deploy script uses
  one wildcard path per deployment.
- CloudFront request pricing varies by region; `PriceClass_100` keeps edges to
  North America and Europe.

### Tear down

CloudFormation cannot delete a non-empty bucket, so empty it first:

```bash
aws s3 rm s3://<BucketName> --recursive
aws cloudformation delete-stack --stack-name my-workspace --region us-east-1
```

`BucketName` is printed by the deploy script and available in the stack outputs.

## Deploy only the movie API (Lambda Function URL)

If the frontend lives on GitHub Pages, you only need the movie proxy in AWS.
`infra/movies.yaml` creates a single Lambda function behind a Function URL — no
CloudFront, API Gateway or S3 — so the only billable dimensions are Lambda
requests/compute (1M requests and 400,000 GB-seconds per month, always free) and
CloudWatch Logs (retention is pinned to 7 days).

```bash
npm run deploy:movies
# or: ./scripts/deploy-movies.sh --region us-east-2 --email you@example.com
```

The script renders `server/movies.cjs` into the template, deploys the stack
(`lonoto-movies` by default) and prints two things:

- `MovieApiEndpoint` — the full URL, e.g.
  `https://<id>.lambda-url.us-east-2.on.aws/<token>/api/movies`
- `MovieApiBase` — the same URL without `/api/movies`, for the frontend build

It also generates a random `MOVIE_PATH_TOKEN`, saves it to `.env.local` and
serves the API under that path segment. Requests to the bare function URL get a
404, so path scanners find nothing.

### Wiring the GitHub Pages build

Set the repository variable `MOVIE_API_BASE` to the printed `MovieApiBase`
value (**Settings → Secrets and variables → Actions → Variables**). The Pages
workflow passes it to the build as `VITE_MOVIE_API_BASE` and enables movie
lookup only when it is set. Locally, `npm run dev` keeps using the same-origin
proxy, so nothing changes.

### How far the URL is protected

Be clear about the limit: the page is static, so anything it sends — the path
token included — ships inside the JavaScript bundle and can be read by anyone
who looks. The token stops scanners, bots and casual curl calls; it is not
authentication. The real ceilings are:

- **OMDb's own key limit** (1,000 requests/day on the free key), which caps
  successful lookups upstream no matter who calls the API;
- **the account's 10 concurrent-execution Lambda limit**, which bounds
  throughput (this account cannot reserve concurrency — reserving any amount
  leaves fewer than the 10 unreserved executions Lambda requires);
- **CORS** limited to `https://devvences.github.io` and `http://localhost:5173`,
  which only constrains browsers, not scripts;
- **a $1 budget with a 1% alert** when `--email` is passed, which emails you on
  the first cent of spend.

For real access control you would need a login (Cognito) or a server that mints
short-lived tokens — both out of scope for a personal notes app.

### Staying at zero cost

This account is on the **Free account plan**, where AWS does not charge for
usage at all until you upgrade to a Paid plan. The plan ends after roughly six
months or when the credits run out, and the account then closes. To keep it
free: do not upgrade. If you ever do upgrade, the Lambda free tier is permanent,
the budget alert fires on the first cent, and deleting the stack stops
everything:

```bash
aws cloudformation delete-stack --stack-name lonoto-movies --region us-east-2
```

## Deploy to GitHub Pages (static only)

GitHub Pages can host the frontend but cannot run the Node movie proxy. The
included workflow (`.github/workflows/deploy-pages.yml`) builds the app for the
project Pages URL and turns movie lookup off, so everything else — notes,
tags, images, calendar, backups, and offline use — works normally.

1. Push the repository to GitHub.
2. Open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Push to `main` (or run the workflow manually). The site is published at
   `https://<user>.github.io/<repo>/` — for this repository,
   `https://devvences.github.io/lonoto/`.

The workflow builds with:

```bash
VITE_BASE_PATH=/lonoto/ VITE_ENABLE_MOVIE_LOOKUP=false npm run build
```

- `VITE_BASE_PATH` sets Vite's `base` (and the PWA manifest `start_url`/`scope`)
  to the project subpath. It must match the repository name.
- `VITE_ENABLE_MOVIE_LOOKUP=false` hides the movie dialog and shows an
  informational message if the `movie` tag is added. Notes and their `movie`
  tag still work; only the automatic details/poster lookup is skipped.
- The workflow writes `dist/.nojekyll` so GitHub Pages serves Vite's files
  without Jekyll processing.

Hash routing (`#/…`) means no SPA 404 rewrites are needed. The same build works
on any static host; set `VITE_BASE_PATH` only when the site is not served from
the domain root.

## Hosting elsewhere

The build is a plain static site. Any static host works as long as it serves
`index.html` for unknown paths; hash routing means deep links are handled
client-side anyway. Set the site root to `dist/`.

Movie lookup needs a same-origin `/api/movies` endpoint. Run `server/dev.cjs`
behind a reverse proxy on that path (with `OMDB_API_KEY` in its environment), or
adapt `server/movies.cjs` to your serverless platform. Without the endpoint the
rest of the app still works; the movie dialog reports that lookup is not
configured.

## Project structure

```
src/
  components/       Board header, search, masonry grid, note cards, dialogs
  db/               Dexie schema, note helpers, sample notes
  editor/           Lexical nodes, plugins, toolbar, theme
  lib/              Search, tags, URLs, images, backups, movie API client
  pages/            BoardPage, EditorPage, CalendarPage
  App.tsx           Routes, lazy editor loading, PWA update UI
  theme.ts          MUI theme and light/dark palettes
  styles.css        Masonry, note content, code, checklist, image styles
server/             OMDb proxy shared by local dev and Lambda
infra/template.yaml CloudFormation: S3 + CloudFront + OAC + movie API
scripts/deploy.sh   Build, render Lambda, deploy, sync, invalidate
scripts/dev.mjs     Start Vite and the local movie API together
public/             Icons and favicon
```

## Keyboard shortcuts

- `Ctrl/Cmd + S` — save immediately without leaving the editor (autosave
  already runs after 500 ms).
- `Ctrl/Cmd + B/I/U` — bold, italic, underline.
- `/` on the board — focus search.
- Markdown shortcuts in the editor — `#`, `-`, `1.`, `>`, `[ ]`, and fenced
  code blocks.
# lonoto
