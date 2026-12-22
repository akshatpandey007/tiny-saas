# tiny-saas

Small personal web apps, served at `apps.akshatpandey.site`, one path per app.

| Path | App |
|---|---|
| `/pdf` | Remove a known password, rename and merge PDFs, all in the browser |

Everything is static: no server code, framework or build step. Each page is one HTML file with its CSS and JS inline, so it loads in a single request.

## Run and test

```sh
npm install
npm run dev      # http://localhost:8787
npx playwright install chromium   # once
npm test         # in a second terminal, while dev is running
```

## Deploy (GitHub Pages)

GitHub Pages publishes the root of `main` on every push (Settings > Pages > Deploy from a branch > `main`, `/ (root)`). `.nojekyll` makes it serve the files as they are. For the custom domain, `apps` at Namecheap is a CNAME record pointing to `akshatpandey007.github.io`.

The site is public: anyone with the link can use it. Don't put private data in these pages.

## Add an app

1. Create `<name>.html`; it is served at `/<name>`.
2. Link it from `index.html`.
3. Add `<name>` to `PAGES` in `sw.js` so it works offline.

Use relative links (`pdf`, `./`), and copy the `<head>` security tags from an existing page.

Put large libraries in `vendor/<library>-<version>/`. The service worker caches those files permanently, so never change one in place; use a new version folder.

## Credits

PDF processing by [QPDF](https://github.com/qpdf/qpdf) (Apache-2.0), using the [qpdf-wasm](https://github.com/neslinesli93/qpdf-wasm) build (ISC).
