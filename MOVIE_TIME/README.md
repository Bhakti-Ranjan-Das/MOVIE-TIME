# MOVIE TIME — VS Code edition

Your updated MOVIE TIME local project, based on the previous published source commit `26e307aeb31134f5303b51a89bf8f782bc735b2d` and upgraded with professional provider-backed login, discovery shelves, a universal search panel, credited-person index and contact/brand details. Includes the title-matched original poster update, movie and TV catalogue, featured titles, IMDb metadata snapshot, reviews, watchlist, collections, vibe charts, responsive UI and persistent SQLite library.

## Run on Windows with VS Code (no npm installation needed)

1. Install Node.js **22.13 or newer** from https://nodejs.org/ (LTS recommended).
2. Extract the entire ZIP file. Open the extracted **MOVIE_TIME** folder in VS Code (File → Open Folder).
3. Open Terminal → New Terminal in VS Code.
4. Run:

   ```powershell
   node local/server.mjs
   ```

5. Visit **http://localhost:3000** in Chrome or Edge. Keep the terminal running. Stop it with Ctrl+C.

You can also run `npm run local` (or `npm.cmd run local` if Windows PowerShell blocks npm.ps1). Or double-click START_MOVIE_TIME.bat from File Explorer. Do not open the HTML by double-clicking: the website needs the local server.

If port 3000 is already occupied, run in PowerShell:
```powershell
$env:PORT=3001
node local/server.mjs
```
Then open http://localhost:3001.

## Database and account behavior

- The SQLite database is created automatically in `data/movie-time.sqlite`. Wait for **Saved to SQLite** after editing a review. Restarting the server, closing the browser or clearing browser data does not erase the database. Do not delete the data folder; use the profile's JSON backup option and copy the whole data folder after stopping the server.
- This portable edition is a **localhost development application**. It supports real Google and SMS OTP sign-in when you configure your provider credentials; see **AUTH_SETUP.md**. Guest mode works without configuration. Verified accounts have their own SQLite libraries. There is no ChatGPT sign-in, cloud sync or public user directory. Do not expose the local server to the public internet.
- The hosted site's account data and credentials are not included. The new database starts empty. To keep your previous local reviews, STOP the old server and copy its entire data folder into this project before launching; the old records remain under the guest profile. Keep the old project as a backup.
- Internet is needed for original poster images and on-demand public metadata. The built-in catalogue and saved reviews work offline; a missing poster shows Poster unavailable, not a different movie's wallpaper.
- The data snapshot is not exhaustive: 214,621 records (including 9 owner-requested entries pending independent verification) as of the export. IMDb data is supplied for the owner's individual, personal and non-commercial use subject to IMDb dataset conditions. Public/commercial use requires appropriate licensing. Posters link to external source images; their rights remain with the holders.

## New discovery features

- Search content, personal collections, credited cast/crew and your private profile with search history. The cast index contains 646,426 distinct credited name strings; identical names are grouped and may refer to different individuals.
- Editorial watch ideas include platform-themed rows, anime, cinema picks and a personal rewind. Streaming availability is not verified; do not treat these as current OTT availability. No invented interest statistics. Where available, exact title poster references are used. Nine requested titles with no verified distinct source record are clearly marked Details pending, and do not use another title’s images.
- Contact: movietimexenjoymovies@gmail.com. The email action opens your email client with a prepared draft.
- Personal brand footer: MOVIE TIME X Enjoys Movies, 𝒜𝓃𝓎 𝒯𝒾𝓂𝑒 𝒾𝓈 𝑀𝑜𝓋𝒾𝑒 𝒯𝒾𝓂𝑒.
- No unsupported app store badges or ownership claim by Moctale/Men of Culture Media.

## Project layout

- `app/site.html` — website HTML and UI shell
- `public/style.css`, `public/responsive.css` — styling for all screen sizes
- `public/app.js`, `public/insight-ui.js`, `public/poster-ui.js` — frontend functionality
- `public/catalog-data.js`, `public/release-catalog.js`, `public/insight-data.js`, `public/credits-imdb/` — catalogue and title metadata
- `public/poster-seeds.js` — verified poster references
- `local/server.mjs` — portable Node HTTP server, SQLite adapter, API routing
- `lib/movie-library.mjs`, `lib/movie-posters.mjs` — review/database validation and poster lookup
- `drizzle/` — database schema migration
- `tests/` — automated tests

The original hosted framework and worker source is also included as a reference. It uses Vinext/Cloudflare D1 and requires separate hosting configuration; it is **not** the way to launch this local edition. The original private hosting project identifier has been removed. See HOSTED-SOURCE-NOTES.md for historical source notes and data provenance; its run/account instructions refer to earlier hosted revisions, not this local edition.

## Test

From the extracted project directory:
```powershell
npm run test
```

No npm dependency installation is needed for the local server or the nine local/core tests. The optional original responsive CSS test (tests/responsive-layout.test.mjs) uses PostCSS from the framework dependencies; run npm ci and npm run test:all if you want to run that suite as well.

### Branding revision
The permanent branding is embedded directly in app/site.html, directly below the navigation and sync status, before all homepage movie recommendations. It loads before the catalogue JavaScript and is hidden on other routes.

### Reliable saved library and artwork
- Watched status, watchlist, reviews, ratings, vibes, collections and profile updates are committed to the account library in D1 (hosted) or SQLite (local).
- Each acknowledged action has a durable database receipt. Retries do not replay old changes, including after app/server restart. Pending changes are kept in a browser outbox and retried on reconnection.
- On the local server, keep `data/movie-time.sqlite` and its database folder when updating the project. Stop the server before backing up or replacing files; never delete the data folder. Sign in with the same configured provider account to recover that account's saved library. Local guest data stays in the local database. The cloud and standalone databases are separate.
- Posters resolve using exact source IDs. TV series with an IMDb identity can also use TVmaze's poster API (with a source link); films use verified Wikipedia/Wikidata poster references. When no verified original is available, a labelled Movie Time cover appears instead of a blank or unrelated picture.
- The email link opens your default email app; the separate **Compose in Gmail** link opens a new Gmail draft addressed to movietimexenjoymovies@gmail.com. No message is sent automatically.
