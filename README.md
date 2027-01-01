# tiny-saas

Small personal web apps, served at `apps.akshatpandey.site`, one path per app.

| Path | App |
|---|---|
| `/pdf` | Unlock, merge, compress, rename and protect PDFs, edit their pages (text, images, signatures), and scan with the camera, all in the browser |
| `/expenses` | Card and bank payments, read from the bank mails twice a day into a private Firebase database, listed and sorted |
| `/movies` | Movies and shows from your Trakt, anime from your AniList: search, track episodes, rate, and share lists |

Everything is static: no server code, framework or build step. Expenses keeps its data in Firebase (Firestore, free plan) and is also served from Firebase Hosting: `firebase deploy --only hosting,firestore`. Each page is one HTML file with its CSS and JS inline, so it loads in a single request.

AI agents: read [AGENTS.md](AGENTS.md) first.

## Run and test

```sh
npm install
npm run dev      # http://localhost:8787
npx playwright install chromium   # once
npm test         # in a second terminal, while dev is running
```

## Deploy (GitHub Pages)

Every push to `main` publishes `public/` through `.github/workflows/deploy.yml`. In the repository's Settings > Pages, the source is GitHub Actions and the custom domain is `apps.akshatpandey.site`. At Namecheap, `apps` is a CNAME record pointing to `akshatpandey007.github.io`.

The site is public: anyone with the link can use it. Don't put private data in these pages.

## Add an app

1. Create `public/<name>.html`; it is served at `/<name>`.
2. In its `<head>`, add `<meta name="version" content="__VERSION__">` and `<script src="update.js" defer></script>`. They give it offline use and its own update message.
3. If it has its own scripts, list them: `<meta name="files" content="name-worker.js other.js">`.
4. Link it from `public/index.html`.

Apps are independent. An app is downloaded and saved only when someone opens it, and has its own version, so changing one never affects another. Don't add shared code beyond `update.js` and `sw.js`.

Use relative links (`pdf`, `./`), and copy the `<head>` security tags from an existing page.

Put large libraries in `public/vendor/<library>-<version>/`. The service worker caches those files permanently, so never change one in place; use a new version folder.

## Credits

PDF processing by [QPDF](https://github.com/qpdf/qpdf) (Apache-2.0), using the [qpdf-wasm](https://github.com/neslinesli93/qpdf-wasm) build (ISC). Page previews by [PDF.js](https://github.com/mozilla/pdf.js) (Apache-2.0). Font: [Geist](https://github.com/vercel/geist-font) (OFL-1.1). Handwriting: [Caveat](https://github.com/googlefonts/caveat), [Kalam](https://github.com/itfoundry/kalam) and [Dancing Script](https://github.com/googlefonts/DancingScript) (OFL-1.1), and Homemade Apple (Apache-2.0).
