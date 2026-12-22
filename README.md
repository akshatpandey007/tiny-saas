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

## Deploy (Cloudflare)

1. Add `akshatpandey.site` to Cloudflare, check that every existing DNS record was copied, then switch the nameservers at Namecheap to the ones Cloudflare gives you.
2. In Workers & Pages, import this GitHub repository. Leave the build command empty; the deploy command is `npx wrangler deploy`.
3. In the Worker's settings, add the custom domain `apps.akshatpandey.site`.
4. In Zero Trust > Access, add a self-hosted application for `apps.akshatpandey.site` with an Allow policy listing your friends' emails. Also turn off or protect the `workers.dev` and preview URLs, which would otherwise bypass that login.

## Add an app

1. Create `public/<name>.html`; it is served at `/<name>`.
2. Link it from `public/index.html`.
3. Add `/<name>` to `PAGES` in `public/sw.js` so it works offline.

Put large libraries in `public/vendor/<library>-<version>/`. Those files are cached permanently, so never change one in place; use a new version folder.

## Credits

PDF processing by [QPDF](https://github.com/qpdf/qpdf) (Apache-2.0), using the [qpdf-wasm](https://github.com/neslinesli93/qpdf-wasm) build (ISC).
