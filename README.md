# Unify Merge

A drop-and-merge game for the Unified Consumption Layer, built for the Ignite conference booth.

**Many data platforms. One unified layer—UCL.**

## The rules

Three rules, and they are the UCL story:

1. **Cloud + Data = Data Product.** Any cloud platform (AWS, Azure, GCP) touching any data
   platform (Snowflake, Databricks) becomes a Data Product, owned by one of the four divisions.
2. **Two Data Products of the same division = that division's core.** The core forms on the
   board, then flies out of it and locks into that division's slot in the UCL layer above.
3. **All four slots filled = UCL absorbs the board.** Every tile still on the board is
   converted into points, then the board is wiped clean and the slots reset.

Because cores leave the board on their own, the player never has to juggle four giant tiles
at once. Points from the absorb scale with how full the board was, so the tension is in
holding a crowded board together until the fourth core lands.

Pharma, Consumer Health, Crop Science and Enabling Functions each have their own colour.

## What the counters show

Above the board (beside it on desktop) the game tracks, live:

- **The UCL layer** — a badge showing `n/4` slots filled, followed by the four division chips.
  A chip fills with its division colour and shows a hex mark once its core has been delivered.
- **Data products per division** — the number on each chip.
- **Platforms dropped**, **data products built**, and **division cores formed** for the round.
- **UCL** — how many times the layer absorbed the board.

On a laptop a **tile guide** sits down the left-hand side, naming every ball on the board:
the three cloud platforms, the two data platforms, and the two things they build.

## Players and the leaderboard

There is **one game mode — the 90 second sprint — and one leaderboard.** Everyone plays the
same round under the same clock, so every score on the board is directly comparable.

Every player enters their **name and division before playing**, which is what makes the
leaderboard useful at a conference: each row shows who scored it, which division they are
from, and how many times they completed UCL. The board keeps the top 25 and is never cleared
from inside the game, so it accumulates across the whole event.

**One board across every device.** Scores are posted to a small serverless function
(`netlify/functions/scores.mjs`) backed by Netlify Blobs, so a score set on someone's phone
shows up on the booth laptop and vice versa. The leaderboard screen says which board you are
looking at: *"Shared board — everyone at the stand"* when the function is reachable, or
*"This device only"* when it is not. If the function is unavailable the game still works and
falls back to a per-browser board, so a network problem at the stand never blocks play.

> The shared board only exists on a **git-connected** deploy, because Netlify has to install
> `@netlify/blobs` and bundle the function. A drag-and-drop Netlify Drop deploy uploads
> static files only, so it runs in per-device mode.

**Next player** on the results screen clears the name and returns to the start screen, which
is the flow for a queue at the stand. **Play again** keeps the same player. **Pause → Restart
round** throws away the current board and starts the same player over, for when someone
fumbles their first few drops.

There is also an all-time count of data products built per division — the healthy-competition
view of which division has contributed the most across the whole event.

## Running it locally

The game itself has no build step and no dependencies. Open `index.html` directly, or serve
the folder so the SVG tiles load over HTTP:

```bash
python -m http.server 4178
```

Then open <http://127.0.0.1:4178/>. The shared leaderboard is skipped in this mode.

To run it with the shared board, use the Netlify CLI, which runs the function too:

```bash
npm install
npx netlify dev
```

## Deploying it for free

### Netlify from git — recommended, and the only way to get the shared board

1. Push this folder to its own repository.
2. In Netlify: **Add new site → Import an existing project**.
3. Build command: leave empty. Publish directory: `.` (`netlify.toml` already sets both, and
   points Netlify at `netlify/functions`.)
4. Netlify installs `@netlify/blobs` and deploys `/api/scores` automatically. Netlify Blobs
   needs no setup or API key — it is provisioned per site.

`netlify.toml` pins `NODE_VERSION = "22"`, and `package-lock.json` is committed, so the
install step is reproducible rather than depending on the build image defaults. If you ever
bump `@netlify/blobs` past 10.x, note that 11.x requires Node 22.12 or newer — an install
failing at the **Install dependencies** stage is almost always that mismatch.

Every push redeploys. The free tier covers a conference booth comfortably.

### Netlify Drop — fastest, but per-device scores only

1. Go to <https://app.netlify.com/drop>.
2. Drag this entire folder onto the page.
3. You get a public URL immediately, e.g. `https://random-name.netlify.app`.
4. In **Site configuration → Change site name**, rename it to something like `unifymerge`.

Drop uploads static files only, so the function never runs and each browser keeps its own
leaderboard. Fine if the booth uses one laptop; not what you want if people play on phones.

### Cloudflare Pages / Vercel / GitHub Pages

All three serve the static game: point them at the repository, leave the build command empty,
and set the output directory to the repository root. The shared leaderboard would need
porting, since `scores.mjs` is written against Netlify Functions and Netlify Blobs.

## Using it at the booth

- Put a **QR code** to the URL on the stand so people play on their own phones. The layout is
  portrait-first and touch-driven.
- Keep a laptop or large screen on the desktop layout: it shows a bigger board, the tile
  guide on the left, and a side panel with the division counts, top three scores and rules.
- Phones and the booth laptop share one leaderboard on a git-connected deploy. Leave the
  leaderboard open on a big screen between players.
- **Scores cannot be trusted.** They are posted from the browser, so anyone who opens the
  dev tools can fake one. The function clamps the score and strips markup from names, which
  stops a nonsense entry wrecking the display, but that is damage control, not security.
  Treat the board as a bit of fun, not a prize mechanism.
- Nothing in the UI clears the board. To reset between days, redeploy with a new blob key or
  clear the site's blob store from the Netlify dashboard.

## Files

| File | Purpose |
| --- | --- |
| `index.html` | Markup, overlays, HUD, tile guide and leaderboard |
| `styles.css` | Dark UCL theme, phone layout, desktop side panel and tile guide |
| `game.js` | Physics, merge rules, divisions, rendering, input, sound, scores |
| `netlify/functions/scores.mjs` | `/api/scores` — the shared leaderboard |
| `package.json`, `package-lock.json` | Exist only so Netlify installs `@netlify/blobs` |
| `tiles/` | Platform logos |
| `ucl-logo.png` | UCL wordmark, also keyed into the unify animation |
| `netlify.toml` | Publish directory, functions directory and security headers |

Tile artwork and the UCL logo are reused from the existing Unify Stack game.
