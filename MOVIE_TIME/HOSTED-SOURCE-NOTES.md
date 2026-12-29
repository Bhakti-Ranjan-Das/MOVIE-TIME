# MOVIE TIME — Movies, Series & Reviews

A responsive, original movie discovery and review website. The expanded catalogue uses a snapshot of Wikidata CC0 film and television records, including dedicated Odia and Hindi sections and film and series records in multiple Indian and international languages. See dist/catalog-sources.json for exact imported counts, source coverage and limitations. The catalogue is not exhaustive; dates, genres and other details are shown only where known. Original category artwork illustrates imported titles rather than representing official posters.

## Features
- Language-focused discovery, search by Latin or available native-script titles, filters and sorting
- Catalogue pagination (40 titles per page), individual title information and source links
- Optional Wikidata online search and metadata lookup, when accessible
- Watchlists, watched history, local ratings and written reviews
- Collection management and local profile

The site is a static HTML/CSS/JavaScript app with browser-local storage. No account authentication, shared user reviews, live OTT catalogue or film playback is connected. Where-to-watch links take the visitor to legal third-party search results. User records on the original site retain the same local storage keys.

## Run using VS Code
Open this folder, then open dist/index.html in a modern browser or use a local static web server. No dependency installation is needed. Online lookup requires internet access to the public Wikidata MediaWiki API.

## Title insights and ratings
- Actual IMDb ratings/vote counts are joined against Wikidata IMDb identifiers; this is a dated snapshot for the owner-only, individual personal and non-commercial project. Source: https://datasets.imdbws.com/title.ratings.tsv.gz. Information courtesy of IMDb (https://www.imdb.com). Used with permission under its [non-commercial data conditions](https://help.imdb.com/article/imdb/general-information/can-i-use-imdb-data-in-my-software/G5JTRESSHJBBHTGX). Commercial publication or advertising requires appropriate IMDb licensing.
- Principal cast/crew credits are matched to over 81,000 IMDb IDs using title.principals, title.crew and name.basics from the licensed non-commercial snapshot. Sharded JSON credit files load on demand to avoid inflating the initial page load. Additional priority credits are preloaded from Wikidata, and unmatched titles fetch available Wikidata credits on demand. Genre and runtime details are matched from title.basics; catalogue filters and IMDb rating sorting use available imported data. Unknown metadata and ratings are displayed as unavailable. Source and IMDb links are supplied.
- All titles have a vibe chart (clearly labelled genre-based suggestions or user-supplied vibes) and personal MOVIE TIME Meter, rating and written review. Reviews and scores remain browser-local, and the meter does not claim to be a community-wide score.
- Site footer includes About, Advertising, Privacy, Terms, and Contact routes. Contact/advertising messages are local drafts that can be copied/downloaded; no contact endpoint, ad placement or business affiliation is configured.

### Account storage (December 2026)
The original catalogue remains unchanged. The site now uses the hosting platform's authenticated ChatGPT identity and a D1 SQLite database. The account library API synchronizes movie and series reviews, ratings, vibe scores, watched history, watchlists, collections and display name. Browser storage is only an offline cache and retry queue. Still-present browser-only data is merged on first successful sign-in; erased browser data cannot be reconstructed. Wait for **Cloud saved** before closing the site. Profile includes sign-out and private JSON library export.
Run `node --test tests/movie-library.test.mjs` to check persistence after database reopen, account isolation, idempotency, concurrent updates, deletion and unauthorized access.

### Expanded cinema catalogue
The refreshed Wikidata CC0 snapshot contains 213,290 unique source records, including 108,588 newly imported records; the original records and stable title IDs are retained. Dedicated Hollywood & English cinema, Bollywood, South Indian and Odia browsing routes support both movies and series. Hollywood includes records with US production country or English original language, and South Indian cinema covers Tamil, Telugu, Kannada and Malayalam. Categories overlap, so counts should not be summed. The dataset includes source-listed television films, short films, miniseries and web series. The site remains a personal, noncommercial project and preserves the existing IMDb attribution and owner-only access. No source can guarantee an exhaustive catalogue; missing titles may be discovered using the online Wikidata search. The expanded data uses official IMDb ratings and title basics datasets and credit shards for available names and credits; missing fields are not fabricated.

### Additional 2026 and Marvel release records

The dated supplement uses factual film title, release date, and available credit fields from Wikipedia's 2026 American, British, Hindi, Tamil, Telugu, Kannada, Malayalam, Odia, Bengali and Marathi film release lists and the MCU/Marvel Comics film lists. Film detail panels link to the corresponding release list and individual film article. Dates describe the listed release territory and are not current streaming availability or guaranteed schedules. Original catalogue IDs, user libraries, and IMDb attribution are preserved; new films lacking a resolved Wikidata ID use stable local IDs and do not receive invented ratings. The supplement is a snapshot, not an exhaustive worldwide film registry. The generator is scripts/catalog/expand-2026.py (Python 3/lxml; input: downloaded list HTML).

### Movie poster references

The app displays exact title-associated poster thumbnails when available, instead of category backgrounds. A small verified seed index covers featured and other popular titles. Other visible titles use a batched same-origin poster lookup, Wikidata sitelinks, and Wikipedia page image metadata, with source-ID validation and poster filename/caption checks. Results are cached and requests are limited to visible items. No asset is mirrored; film details link to the original file and rights information. Some poster images are copyrighted/non-free; this owner-private catalogue uses small references for film identification and review, not a claim of a reuse license. A poster is marked unavailable if a reliable match cannot be established. A licensed provider such as TMDB is needed for wider coverage or public/commercial use.
