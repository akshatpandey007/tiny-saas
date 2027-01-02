# Guide for AI agents

Read this before changing anything. `README.md` covers running, deploying and adding an app; this file covers how the owner likes to work, and what has been learned the hard way.

This repository and its site are public. Never commit private data: no emails, no real documents, no screenshots of them. Make up sample files for tests and pictures.

## Working with the owner

- **Ask before publishing, every time.** A push to `main` goes live. Work on a branch, show a picture of the result, then ask "Do you want me to publish this?" A yes covers that one change only.
- **Design talk comes before code** when they say so. If they ask a question, answer it; don't start building.
- **"Exact" means exact.** When they point at a design they like, copy it. Don't improve it or add your own style.
- **Do what was asked, and no more.** Suggest extras in a line; don't build them unasked.
- **Write short, plain replies.** They are not a programmer and usually read on an iPhone. Say what changed for them and how to use it. Leave out code, file names and test details unless asked.
- **Be straight.** Say what wasn't tested, what the limits are, and when you were wrong. Never claim something works on a real iPhone from a simulated one.
- **Do the technical steps yourself** where you can. If only they can do a step, give exact taps, one at a time.
- Their screenshots come from a real iPhone, usually with the app on the Home Screen. Trust them over your own tests.

## Look and feel

- Clean, classy and calm: orange (`#ff4f00`) with black, greys and white. Light and dark mode both have to look right.
- Few words. Prefer a clear button to an explanation, and one short hint to a paragraph.
- Orange is for the main action only. Never draw outlines or tints over the content someone is trying to read.
- Things happen where you touch them: edit text on the page itself, not in a separate box.
- Do heavy work only when it is needed (on Preview or Save, not before), and never do it twice.
- Show real numbers, such as the exact final size, not estimates.
- Design for a phone first: 44px touch targets, safe areas, and the keyboard open.

## Rules for the code

- **Light and fast comes first.** Static files, no framework, no build step. Add no library without saying what it weighs and getting a yes.
- **Apps are independent.** The home page is only a collection. A new app must not slow down, share code with, or trigger an update message in another one.
- Load big engines (`qpdf`, `pdf.js`) and handwriting fonts only on first use.
- Files never leave the device. No uploads, analytics or outside requests; the `Content-Security-Policy` in each page enforces this, so keep it. There are three exceptions. Movies reaches only Trakt and AniList, straight from the phone: both sign-ins work without a secret, so there is no server, and the lists and history live in those accounts. The other is Expenses, which reaches its own Firebase project (sign-in, and the Firestore database that holds the payments) and the owner's vault Worker on Cloudflare (`expenses-vault.akshat-expenses.workers.dev`). Only accounts listed in `owners/` can read the database (see `firestore.rules`). The reader in the private `expenses-reader` repository writes the payments, twice a day; the vault keeps the Gmail sign-ins and statement passwords, which the app can save but never read back. The app itself never reads email. The third is Tend: once its owner signs in, it keeps a copy of its entries in the same Firebase project, under that account only; before that everything stays on the phone.
- Match the style around you: plain JavaScript, small functions, short comments that say why.

## Where things are

| File | What it does |
|---|---|
| `public/index.html` | Home page: the list of apps |
| `public/pdf.html` | The PDF app: page, styles and logic |
| `public/engine.js` | Its background worker: qpdf, compression, writing changed text and signatures |
| `public/expenses.html` | The expenses app: shows the payments the reader adds to its Firebase database, its Notifications, and the settings for Gmail inboxes and statement passwords |
| `public/movies.html` | The movies app: search, lists, episodes, ratings and shared lists, from Trakt (movies and shows) and AniList (anime) |
| `public/tend.html` | Tend, the habit app. The look follows a reference the owner chose: dark olive glass, thin lit edges, an italic serif title, no orange. One screen: a streak card that turns into the chosen habit, a row of habits, and a consistency score with its line. The owner turned down full-page habit lists and busy layouts. The mood and sleep screens are in the file but hidden until their look is agreed |
| `firestore.rules`, `firebase.json` | Who can read the Expenses database, and the Firebase Hosting site that serves the app |
| `public/update.js`, `public/sw.js` | The only shared code: offline use and "New update available" |
| `test/site.cjs` | Home page, offline use, and that apps stay independent |
| `test/pdf.cjs` | The PDF app from start to finish, in a real browser |
| `test/expenses.cjs` | The expenses app, with made-up payments and a pretend Firebase |
| `test/movies.cjs` | The movies app, with made-up titles and a pretend Trakt and AniList |
| `test/tend.cjs` | Tend, with made-up habits and a pretend Firebase |
| `test/pdf-edit.cjs` | Text styles, handwriting, images and photographed signatures |

## Before you say it's done

1. Run all the tests with the dev server on. They don't depend on each other, so run them at the same time. Run the PDF ones with `BASE_URL=http://localhost:8787/tiny-saas` too: the site must work from a subfolder.
2. Add a check to the tests for each new behaviour.
3. Look at it: take phone-sized screenshots in light and dark, and open the PDF that was saved.
4. A test that fails now and then is a bug to find, not one to retry. Never skip or weaken a test to make it pass.

## Publishing, after a yes

1. Merge the branch into `main` (fast-forward) and push.
2. Wait for the "Deploy to GitHub Pages" run. If it fails, start a new run of the workflow; re-running the failed job doesn't work.
3. Check that the live files match the repository (`__VERSION__` is replaced by a hash), then run all the tests with `BASE_URL=https://apps.akshatpandey.site`.
4. Tell them it's live, and what to check on their iPhone.

## Known traps

- **iPhone keyboard:** it opens only if `focus()` runs directly inside a tap, not after a timer or an `await`. It covers the page rather than shrinking it, so size things with `visualViewport`. Inputs under 16px make Safari zoom in.
- **iPhone long press** selects text and buttons. Turn selection off wherever people hold or drag, and on only for real text.
- **Haptics on iPhone:** since iOS 26.5 a page can tick only when a finger lands on a real `<input type=checkbox switch>`. Tend lays an unseen one over each button; script can't trigger it.
- **Saving on iPhone:** from the Home Screen the app uses the share sheet ("Save to Files"); in Safari it downloads. The owner chose to leave this as it is.
- **Changed text is covered, not deleted.** The old words stay in the file. Never describe it as safe for hiding private details.
- New text uses the standard PDF fonts, or a handwriting font that is put into the file (`loadHand` in `pdf.html`). Letters the font lacks (₹, Hindi, emoji) are added as small pictures.
- A dialog's `close` event arrives late, after the dialog may have been opened again.
- Large scans can run a phone out of memory: work on one picture at a time and free canvases.
- **Trakt:** adding an episode that is already watched counts it twice, so send only the missing ones. Each refresh token works once. Posters must be kept on the phone, and a copy of its catalogue must not be shipped with the app. It allows one change a second and 500 reads in five minutes.
- **Trakt search:** for half-typed words only `/search/…/exact` ranks well; the plain search is for other spellings.
- **AniList** allows about 30 requests a minute and finds only whole words, so the 500 most popular anime are kept on the phone.
- Files in `public/vendor/` are cached forever. Never edit one; add a new version folder.
