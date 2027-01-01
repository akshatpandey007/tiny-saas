// The movies app from start to finish, in a real browser, with a pretend Trakt and AniList. All titles and people are made up.
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:8787';
const SHOTS = process.env.SHOTS;   // a folder to put screenshots in

/* ---------- the pretend services ---------- */
const COLOURS = ['#8a4b2a', '#274c5e', '#5b3a6e', '#3f5d3a', '#a0722b', '#6e2f3a', '#2f3f6e', '#4a4a4e'];
const ids = n => ({ trakt: n, slug: 't' + n, imdb: 'tt' + (1000000 + n), tmdb: n });
const title = (type, n, name, year, votes, more) => ({
  title: name, original_title: name, year, ids: ids(n), votes, rating: 7, runtime: type === 'movie' ? 128 : 45, genres: ['drama', 'science-fiction'], colors: { poster: [COLOURS[n % 8], '#111111'] },
  overview: 'A made-up story about ' + name + '. '.repeat(1) + 'It goes on for a while, so there is enough text to fill several lines on a small phone and show what happens when a description is longer than the space it has been given on the page.',
  images: { poster: ['media.trakt.tv/' + type + 's/' + n + '/medium/poster.webp'] }, ...(type === 'show' && { aired_episodes: 6, status: 'returning series' }), ...more,
});
const MOVIES = [[1, 'Interstellar Harbour', 2014, 90000], [2, 'The Quiet Orbit', 2019, 20000], [3, 'Dune Walkers', 2021, 70000], [4, 'Paper Lanterns', 2008, 900], [5, 'Breakwater', 2022, 300], [6, 'Northbound', 2024, 5000], [7, 'A Very Long Name for a Film About Almost Nothing at All', 2020, 40], [8, 'Café Lumière Bleue', 2003, 800], [9, 'Salt Roads', 2017, 2000], [10, 'Glass Season', 2023, 1500]].map(a => title('movie', ...a));
const SHOWS = [[21, 'Breaking Tide', 2008, 99000], [22, 'The Office Above', 2005, 32000], [23, 'Harbour Lights', 2020, 400]].map(a => title('show', ...a));
SHOWS.push(title('show', 29, 'Interstellar Ninja', 2011, 5000, { genres: ['anime'] }));
const ANIME = [[101, 'Hoshi no Michi', 'Path of Stars', 12, 88], [102, 'Ao no Kaze', 'Blue Wind', 24, 81], [103, 'Yuki Film', 'Snow Film', 1, 79], [104, 'Mirai Express', 'Future Express', null, 75]].map(([id, romaji, english, episodes, averageScore]) => ({
  id, title: { userPreferred: romaji, english, romaji }, seasonYear: 2020, format: episodes === 1 ? 'MOVIE' : 'TV', status: episodes ? 'FINISHED' : 'RELEASING', episodes, duration: 24, averageScore, popularity: 5000 - id, genres: ['Adventure'],
  description: 'A <i>gentle</i> story.<br><br>With a second part &amp; <script>window.bad = 1</scr' + 'ipt>more.', nextAiringEpisode: episodes ? null : { episode: 8, airingAt: Math.floor(Date.now() / 1000) + 3 * 86400 },
  coverImage: { large: 'https://s4.anilist.co/file/' + id + '.jpg', extraLarge: 'https://s4.anilist.co/file/x' + id + '.jpg', color: COLOURS[id % 8] },
}));
const find = (list, id) => list.find(x => (x.ids?.trakt || x.id) === id);

function services() {
  const world = {
    log: [], posts: [], code: '', fail: 0, delay: 0, badToken: false, access: 'access-1', refreshes: 0,
    watch: [2, 23], movies: { 4: { at: '2026-01-02T10:00:00.000Z', n: 2 } }, eps: { 21: ['1x1', '1x2'] }, rate: { 4: 8 }, lists: [{ id: 900, name: 'Rainy days', privacy: 'private', items: [9, 21] }], stamp: 1,
    ani: { 101: { status: 'CURRENT', progress: 3, score: 0, l: ['Cosy'], hidden: false }, 103: { status: 'PLANNING', progress: 0, score: 0, l: [], hidden: false } }, aniLists: ['Cosy'],
  };
  const stamp = () => '2026-01-01T00:00:0' + (world.stamp % 10) + '.' + String(world.stamp).padStart(3, '0') + 'Z';
  const wrap = n => { const m = find(MOVIES, n); return m ? { type: 'movie', movie: m } : { type: 'show', show: find(SHOWS, n) }; };
  const SEASONS = [[1, 4], [2, 2]];
  const progress = n => {
    const done = world.eps[n] || [];
    const seasons = SEASONS.map(([number, count]) => ({ number, aired: count, episodes: Array.from({ length: count }, (_, i) => ({ number: i + 1, completed: done.includes(number + 'x' + (i + 1)), last_watched_at: done.includes(number + 'x' + (i + 1)) ? '2026-01-03T00:00:00.000Z' : null })) }));
    const s = seasons.find(s => s.episodes.some(e => !e.completed)), e = s?.episodes.find(e => !e.completed);
    return { aired: 6, completed: done.length, seasons, next_episode: e ? { season: s.number, number: e.number, title: 'Part ' + e.number, ids: { trakt: n * 100 + e.number } } : null };
  };
  const pageOf = (url, list, head = true) => {
    const page = +url.searchParams.get('page') || 1, limit = Math.min(+url.searchParams.get('limit') || 10, 250);
    return { json: list.slice((page - 1) * limit, page * limit), headers: head ? { 'x-pagination-page-count': String(Math.max(1, Math.ceil(list.length / limit))) } : {} };
  };
  const named = (url, exact) => {
    const q = url.searchParams.get('query').toLowerCase();
    return [...MOVIES.map(m => ({ type: 'movie', movie: m })), ...SHOWS.map(s => ({ type: 'show', show: s }))].filter(x => (x.movie || x.show).title.toLowerCase().includes(exact ? q : q.slice(0, 3)));
  };
  function trakt(req, url) {
    const p = url.pathname, m = req.method(), body = req.postData() ? JSON.parse(req.postData()) : null, who = req.headers().authorization;
    if (req.headers()['trakt-api-key'].length < 40) return { status: 403 };
    let g;
    if (m === 'GET') {
      if (/^\/search\/movie,show(\/exact)?$/.test(p)) return pageOf(url, named(url, p.endsWith('exact')));
      if (p === '/movies/watched/all') return pageOf(url, MOVIES.slice(0, 4).map(movie => ({ movie })));
      if (p === '/shows/watched/all') return pageOf(url, SHOWS.map(show => ({ show })));
      if (p === '/movies/trending') return pageOf(url, MOVIES.slice(0, 6).map(movie => ({ movie })));
      if ((g = p.match(/^\/(movies|shows)\/(\d+)\/ratings$/))) return { json: { trakt: { rating: 7 }, imdb: { rating: +g[2] % 2 ? 8.7 : 7, votes: 1005182 } } };
      if ((g = p.match(/^\/lists\/(\d+)(\/items\/movie,show)?$/))) {
        const l = world.lists.find(l => l.id === +g[1] && l.privacy === 'public');
        return !l ? { status: 404 } : g[2] ? pageOf(url, l.items.map(wrap)) : { json: { name: l.name, user: { username: 'sample' } } };
      }
    }
    if (who !== 'Bearer ' + world.access) return { status: 401 };
    if (m !== 'GET') {
      world.posts.push([m, p, body]);
      if (world.fail) { const status = world.fail; world.fail = 0; return { status }; }
      world.stamp++;
    }
    const n = body && (body.movies || body.shows)?.[0].ids.trakt;
    switch (m + ' ' + p) {
      case 'GET /sync/last_activities': return { json: { watchlist: { updated_at: stamp() }, movies: { watched_at: stamp(), rated_at: stamp() }, episodes: { watched_at: stamp() }, shows: { rated_at: stamp() }, lists: { updated_at: stamp() } } };
      case 'GET /users/settings': return { json: { user: { username: 'sample' }, limits: { list: { count: 3 } } } };
      case 'GET /sync/watchlist/movie,show/added/desc': return pageOf(url, world.watch.map(wrap));
      case 'GET /sync/watched/movies': return pageOf(url, Object.entries(world.movies).map(([n, w]) => ({ plays: w.n, last_watched_at: w.at, movie: find(MOVIES, +n) })));
      case 'GET /sync/watched/shows': return pageOf(url, Object.entries(world.eps).filter(([, e]) => e.length).map(([n, e]) => ({ plays: e.length, last_watched_at: '2026-01-03T00:00:00.000Z', show: find(SHOWS, +n) })));
      case 'GET /sync/ratings/movies': return pageOf(url, Object.entries(world.rate).filter(([n]) => +n < 20).map(([n, rating]) => ({ rating, movie: find(MOVIES, +n) })));
      case 'GET /sync/ratings/shows': return pageOf(url, Object.entries(world.rate).filter(([n]) => +n > 20).map(([n, rating]) => ({ rating, show: find(SHOWS, +n) })));
      case 'GET /sync/progress/up_next_nitro': return pageOf(url, Object.keys(world.eps).filter(n => world.eps[n].length && progress(n).next_episode).map(n => ({ show: find(SHOWS, +n), progress: progress(+n) })), false);
      case 'GET /users/me/lists': return pageOf(url, world.lists.map(l => ({ name: l.name, type: 'personal', privacy: l.privacy, ids: { trakt: l.id } })));
      case 'POST /users/me/lists': { if (world.lists.length >= 3) return { status: 420 }; const l = { id: 900 + world.lists.length, name: body.name, privacy: body.privacy, items: [] }; world.lists.push(l); return { status: 201, json: { name: l.name, ids: { trakt: l.id }, privacy: l.privacy } }; }
      case 'POST /sync/watchlist': world.watch.unshift(n); return { status: 201, json: {} };
      case 'POST /sync/watchlist/remove': world.watch = world.watch.filter(x => x !== n); return { json: {} };
      case 'POST /sync/ratings': world.rate[n] = (body.movies || body.shows)[0].rating; return { status: 201, json: {} };
      case 'POST /sync/ratings/remove': delete world.rate[n]; return { json: {} };
      case 'POST /sync/history': case 'POST /sync/history/remove': {
        const off = p.endsWith('remove');
        if (body.movies) { if (off) delete world.movies[n]; else { world.movies[n] = { at: body.movies[0].watched_at, n: 1 }; world.watch = world.watch.filter(x => x !== n); } }
        else for (const s of body.shows[0].seasons) for (const e of s.episodes) { const id = s.number + 'x' + e.number, list = world.eps[n] ||= []; if (off) world.eps[n] = list.filter(x => x !== id); else { assert(!list.includes(id), 'an episode was added twice'); list.push(id); } }
        return { status: off ? 200 : 201, json: {} };
      }
    }
    if ((g = p.match(/^\/shows\/(\d+)\/progress\/watched$/))) return { json: progress(+g[1]) };
    if ((g = p.match(/^\/users\/me\/lists\/(\d+)(\/items.*)?$/))) {
      const l = world.lists.find(l => l.id === +g[1]);
      if (m === 'GET') return pageOf(url, l.items.map(wrap));
      if (m === 'PUT') { l.privacy = body.privacy; return { json: {} }; }
      if (m === 'DELETE') { world.lists = world.lists.filter(x => x !== l); return { status: 204 }; }
      if (g[2] === '/items') l.items.push(n); else l.items = l.items.filter(x => x !== n);
      return { json: {} };
    }
    throw new Error('Unexpected Trakt request: ' + m + ' ' + p);
  }
  const aniEntry = id => { const e = world.ani[id]; return { id: +id * 10, mediaId: +id, status: e.status, score: e.score, progress: e.progress, hiddenFromStatusLists: e.hidden, customLists: Object.fromEntries(world.aniLists.map(l => [l, e.l.includes(l)])), updatedAt: 1767000000 }; };
  function anilist(req) {
    const f = new URLSearchParams(req.postData()), q = f.get('query'), v = JSON.parse(f.get('variables')), signed = req.headers().authorization === 'Bearer ani-1';
    if (q.includes('SaveMediaListEntry')) {
      assert(signed); world.posts.push(['ani', v]);
      if (world.fail) { const status = world.fail; world.fail = 0; return { status, json: { errors: [{ status }] } }; }
      world.ani[v.mediaId] = { status: v.status, progress: v.progress, score: v.scoreRaw / 10, l: v.customLists, hidden: v.hidden };
      return { SaveMediaListEntry: aniEntry(v.mediaId) };
    }
    if (q.includes('DeleteMediaListEntry')) { world.posts.push(['ani-del', v.id]); delete world.ani[v.id / 10]; return { DeleteMediaListEntry: { deleted: true } }; }
    if (q.includes('UpdateUser')) { world.aniLists = v.n; return { UpdateUser: { id: 1 } }; }
    if (q.includes('DeleteCustomList')) { world.aniLists = world.aniLists.filter(l => l !== v.n); return { DeleteCustomList: { deleted: true } }; }
    if (q.includes('MediaListCollection')) {
      assert(signed || v.u);
      const entries = Object.keys(world.ani).map(id => ({ ...aniEntry(id), media: find(ANIME, +id) }));
      return { MediaListCollection: { lists: [{ name: 'All', isCustomList: false, entries }, ...world.aniLists.map(name => ({ name, isCustomList: true, entries: entries.filter(e => e.customLists[name]) }))] } };
    }
    if (q.includes('Viewer')) { assert(signed); return { Viewer: { id: 1, name: 'sample', mediaListOptions: { animeList: { customLists: world.aniLists } } } }; }
    if (v.q) return { Page: { media: ANIME.filter(a => (a.title.romaji + ' ' + a.title.english).toLowerCase().includes(v.q.toLowerCase())) } };
    return Object.fromEntries([...q.matchAll(/p(\d+):Page/g)].map(([, n]) => ['p' + n, { media: n === '1' ? ANIME.slice(0, 2) : [] }]));
  }
  world.attach = async ctx => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
    const serve = answer => async route => {
      const req = route.request(), url = new URL(req.url());
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      world.log.push(req.method() + ' ' + url.pathname + url.search);
      if (world.delay) await new Promise(r => setTimeout(r, world.delay));
      try {
        const a = answer(req, url);
        await route.fulfill({ status: a.status || 200, headers: { ...cors, ...a.headers }, contentType: a.type || 'application/json', body: a.body ?? (a.status === 204 ? '' : JSON.stringify(a.json ?? {})) });
      } catch (e) { world.broke = e; await route.abort().catch(() => {}); }
    };
    const art = (req, url) => ({ type: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 300" width="200" height="300"><rect width="200" height="300" fill="' + COLOURS[(+url.pathname.match(/\d+/g).at(-1)) % 8] + '"/><circle cx="100" cy="120" r="56" fill="#fff" opacity=".22"/><path d="M0 230Q100 170 200 230V300H0Z" fill="#000" opacity=".25"/></svg>' });
    await ctx.route('https://api.trakt.tv/**', serve(trakt));
    await ctx.route('https://media.trakt.tv/**', serve(art));
    await ctx.route('https://s4.anilist.co/**', serve(art));
    await ctx.route('https://graphql.anilist.co/**', serve(req => { const d = anilist(req); return d.json ? d : { json: { data: d } }; }));
    await ctx.route('https://auth.trakt.tv/oauth/token', serve(async () => {}));
    await ctx.unroute('https://auth.trakt.tv/oauth/token');
    await ctx.route('https://auth.trakt.tv/oauth/**', serve((req, url) => {
      if (url.pathname.endsWith('/authorize')) { world.code = url.searchParams; return { type: 'text/html', body: '<h1>Trakt</h1>' }; }
      const b = JSON.parse(req.postData());
      if (url.pathname.endsWith('/revoke')) { world.revoked = b.token; return {}; }
      assert.equal(b.client_secret, undefined);
      if (b.grant_type === 'authorization_code') {
        const hash = require('node:crypto').createHash('sha256').update(b.code_verifier).digest('base64url');
        if (b.code !== 'good' || hash !== world.code.get('code_challenge')) return { status: 400 };
        return { json: { access_token: world.access, refresh_token: 'refresh-1', expires_in: 86400 } };
      }
      if (b.refresh_token !== 'refresh-' + (world.refreshes + 1)) return { status: 400 };
      world.refreshes++; world.access = 'access-' + (world.refreshes + 1);
      return { json: { access_token: world.access, refresh_token: 'refresh-' + (world.refreshes + 1), expires_in: 86400 } };
    }));
    await ctx.route('https://anilist.co/**', r => r.fulfill({ contentType: 'text/html', body: '<h1>AniList</h1>' }));
  };
  return world;
}

/* ---------- the checks ---------- */
const until = async (test, what) => { for (let i = 0; i < 100; i++) { if (await test()) return; await new Promise(r => setTimeout(r, 50)); } assert.fail('Never happened: ' + what); };
const problems = [];
async function start(browser, { dark, world = services() } = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, hasTouch: true, colorScheme: dark ? 'dark' : 'light', serviceWorkers: 'block' });
  await world.attach(ctx);
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  page.on('pageerror', e => problems.push(String(e)));
  page.on('console', m => { if (/Content Security Policy/i.test(m.text())) problems.push(m.text()); });
  const shot = async name => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: SHOTS + '/' + name + (dark ? '-dark' : '') + '.png' }); } };
  const tap = (name, opt) => page.getByRole('button', { name, ...opt }).click();
  return { ctx, page, world, shot, tap };
}
async function signIn({ page, world, tap }) {
  await page.goto(BASE + '/movies');
  await tap('Sign in with Trakt');
  await page.getByRole('heading', { name: 'Trakt' }).waitFor();
  assert.equal(world.code.get('code_challenge_method'), 'S256');
  assert.equal(world.code.get('redirect_uri'), BASE + '/movies');
  await page.goto(BASE + '/movies?code=good&state=' + world.code.get('state'));
  await page.getByText('Breaking Tide').waitFor();
  assert.equal(new URL(page.url()).search, '');
}
async function signInAni({ page, tap }) {
  await page.getByRole('tab', { name: 'Anime' }).click();
  await tap('Sign in with AniList');
  await page.getByRole('heading', { name: 'AniList' }).waitFor();
  await page.goto(BASE + '/movies#access_token=ani-1&token_type=Bearer&expires_in=31536000');
  await page.getByText('Hoshi no Michi').waitFor();
  assert.equal(new URL(page.url()).hash, '');
}
const names = page => page.locator('#found .row b').allTextContents();

const checks = {
  async 'search without an account'(browser) {
    const t = await start(browser), { page, world, shot } = t;
    await page.goto(BASE + '/movies');
    await page.getByText('Trending now').waitFor();
    await page.locator('#home .grid b').first().waitFor();
    await shot('signed-out');
    // Popular titles answer before the network does.
    world.delay = 1500;
    await page.locator('#q').pressSequentially('bre');
    assert.equal((await names(page))[0], 'Breaking Tide');
    world.delay = 0;
    await until(async () => (await names(page)).includes('Breakwater'), 'results from Trakt join in');
    assert.equal((await names(page))[0], 'Breaking Tide');
    // A missing letter still finds it, and anime stays in its own tab.
    await page.fill('#q', 'interstelar');
    assert.equal((await names(page))[0], 'Interstellar Harbour');
    await page.fill('#q', 'interstellar');
    await until(() => world.log.some(l => l.includes('exact') && l.endsWith('query=interstellar')), 'search is sent');
    await page.waitForTimeout(300);
    assert.deepEqual((await names(page)).filter(n => /Ninja/.test(n)), []);
    await page.fill('#q', 'cafe lum');
    await until(async () => (await names(page))[0] === 'Café Lumière Bleue' || !(await names(page)).length, 'accents');
    // Typing fast asks once, and going back a letter asks nothing.
    await page.fill('#q', ''); await page.waitForTimeout(100);
    world.log.length = 0;
    await page.locator('#q').pressSequentially('harbour', { delay: 15 });
    await until(async () => (await names(page)).includes('Harbour Lights'), 'harbour');
    await page.waitForTimeout(300);
    assert.equal(world.log.filter(l => l.includes('/exact')).length, 1);
    await page.fill('#q', 'zzzz'); await page.getByText('Nothing found.').waitFor();
    const before = world.log.filter(l => l.includes('/search')).length;
    await page.fill('#q', 'harbour'); await page.waitForTimeout(300);
    assert.equal(world.log.filter(l => l.includes('/search')).length, before);
    await until(() => page.locator('#found .row', { hasText: 'Harbour Lights' }).getByText('8.7').isVisible(), 'the IMDb rating');
    await shot('search');
    // Details without an account: no changes possible without signing in.
    await page.locator('#found .row .go').first().click();
    await page.getByRole('link', { name: /IMDb/ }).waitFor();
    assert.match(await page.getByRole('link', { name: /IMDb/ }).getAttribute('href'), /^https:\/\/www\.imdb\.com\/title\/tt\d+\/$/);
    await page.locator('#detail').getByRole('button', { name: 'Watchlist' }).click();
    await page.getByRole('heading', { name: 'Accounts' }).waitFor();
    assert.equal(world.posts.length, 0);
    await t.ctx.close();
  },
  async 'search when the service fails'(browser) {
    const t = await start(browser), { page } = t;
    await page.goto(BASE + '/movies');
    await page.locator('#home .grid b').first().waitFor();
    await page.route('https://api.trakt.tv/search/**', r => r.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' } }));
    await page.fill('#q', 'xkcd');
    await page.getByText('Search isn\u2019t answering').waitFor();
    await page.unroute('https://api.trakt.tv/search/**');
    await t.ctx.close();
  },
  async 'a sign-in that was not started here is refused'(browser) {
    const t = await start(browser), { page } = t;
    await page.goto(BASE + '/movies#access_token=stranger&expires_in=99');
    await page.getByText('Sign-in took too long').waitFor();
    await page.goto(BASE + '/movies?code=good&state=wrong');
    await page.getByText('Sign-in took too long').waitFor();
    assert.equal(await page.evaluate(() => localStorage['movies.ani'] || localStorage['movies.trakt'] || ''), '');
    await t.ctx.close();
  },
  async 'movies and shows'(browser) {
    const t = await start(browser), { page, world, tap, shot } = t, detail = page.locator('#detail');
    await signIn(t);
    await shot('watching');
    // +1, and Undo.
    await page.getByText('S1 E3').waitFor();
    await tap(/^Watched S1 E3/);
    await page.getByText('S1 E4').waitFor();
    assert.deepEqual(world.eps[21], ['1x1', '1x2', '1x3']);
    await tap('Undo');
    await until(() => world.eps[21].length === 2, 'undo is sent');
    await page.getByRole('button', { name: /^Watched S1 E3/ }).waitFor();
    // Details: episodes, a whole season, the last one.
    await page.getByText('Breaking Tide').click();
    await page.getByText('Episodes · 2 of 6').waitFor();
    await detail.getByRole('link', { name: /IMDb 8.7/ }).waitFor();
    await shot('show');
    await tap('Season 1 episode 4');
    await until(() => world.eps[21].includes('1x4'), 'episode 4 is sent');
    await page.getByText('Episodes · 3 of 6').waitFor();
    await tap('Mark season');   // only the one still missing: the pretend Trakt refuses doubles
    await page.getByText('Episodes · 4 of 6').waitFor();
    await tap('Season 2', { exact: true }); await tap('Mark season');
    await page.getByText('all caught up').waitFor();
    assert.equal(world.eps[21].length, 6);
    await detail.getByRole('button', { name: 'Watched', exact: true }).waitFor();
    await tap('Close');
    await page.getByRole('button', { name: /^Watched 2/ }).click();
    await page.locator('#home .grid').getByText('Breaking Tide').waitFor();
    // A movie: watched, rated, in a list. It leaves the watchlist.
    await page.getByRole('button', { name: /^Watchlist/ }).click();
    await shot('watchlist');
    await page.getByText('The Quiet Orbit').click();
    await detail.getByRole('button', { name: 'Watched', exact: true }).click();
    await until(() => world.movies[2], 'watched is sent');
    await tap('9 out of 10'); await until(() => world.rate[2] === 9, 'the rating is sent');
    await page.getByText('Your rating: 9').waitFor();
    await detail.getByRole('button', { name: 'Rainy days' }).click();
    await until(() => world.lists[0].items.includes(2), 'the list is sent');
    await page.waitForTimeout(200);
    await shot('movie');
    await tap('9 out of 10'); await until(() => !(2 in world.rate), 'the rating is removed');
    await tap('Close');
    assert(!(await page.locator('#home').textContent()).includes('The Quiet Orbit'));
    // Removing something watched twice asks first.
    await page.getByRole('button', { name: /^Watched 3/ }).click();
    await page.getByText('Paper Lanterns').click();
    page.once('dialog', d => { assert.match(d.message(), /2 watches/); d.dismiss(); });
    await detail.getByRole('button', { name: 'Watched', exact: true }).click();
    assert(world.movies[4]);
    await tap('Close');
    // Trakt says no: the change is taken back.
    await page.fill('#q', 'dune'); world.fail = 500;
    await tap('Watchlist: Dune Walkers');
    await page.getByText('That didn\u2019t save').waitFor();
    await until(async () => await page.getByRole('button', { name: 'Watchlist: Dune Walkers' }).getAttribute('aria-pressed') === 'false', 'taken back');
    await tap('Watchlist: Dune Walkers');
    await until(() => world.watch.includes(3), 'the second try is saved');
    await tap('Clear search');
    await t.ctx.close();
  },
  async 'a title is in one place only'(browser) {
    const world = services();
    // Trakt says both: a movie watched and on the watchlist, a show started and on the watchlist.
    world.watch = [4, 21, 2];
    const t = await start(browser, { world }), { page, tap, shot } = t, detail = page.locator('#detail');
    const shelf = async name => { await page.getByRole('button', { name: new RegExp('^' + name) }).first().click(); return (await page.locator('#home').textContent()); };
    const where = async title => { const on = []; for (const s of ['Watching', 'Watchlist', 'Watched']) if ((await shelf(s)).includes(title)) on.push(s); return on.join(); };
    await signIn(t);
    assert.equal(await where('Paper Lanterns'), 'Watched');
    assert.equal(await where('Breaking Tide'), 'Watching');
    assert.equal(await where('The Quiet Orbit'), 'Watchlist');
    // Watched: the watchlist is not offered, and unticking Watched brings it back.
    await shelf('Watchlist'); await page.getByText('The Quiet Orbit').click();
    await detail.getByRole('button', { name: 'Watched', exact: true }).click();
    await until(() => world.movies[2], 'watched is sent');
    assert.equal(await detail.getByRole('button', { name: 'Watchlist' }).count(), 0);
    await shot('watched-only');
    await tap('Close');
    assert.equal(await where('The Quiet Orbit'), 'Watched');
    await page.locator('#home .grid').getByText('The Quiet Orbit').click();
    await detail.getByRole('button', { name: 'Watched', exact: true }).click();
    await until(() => !world.movies[2], 'unwatched is sent');
    await detail.getByRole('button', { name: 'Watchlist' }).click();
    await until(() => world.watch.includes(2), 'back on the watchlist');
    await tap('Close');
    assert.equal(await where('The Quiet Orbit'), 'Watchlist');
    // Search says where each one is, and offers the watchlist only for the rest.
    await page.fill('#q', 'breaking'); await page.getByRole('img', { name: 'Watching', exact: true }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Watchlist: Breaking Tide' }).count(), 0);
    await shot('search-watching');
    await page.getByText('Breaking Tide').click(); await page.getByText('Episodes · 2 of 6').waitFor();
    assert.equal(await detail.getByRole('button', { name: 'Watchlist' }).count(), 0);
    await t.ctx.close();
  },
  async 'lists and sharing'(browser) {
    const t = await start(browser), { page, world, tap, shot } = t;
    await signIn(t);
    await tap('New list');
    await page.getByLabel('List name').fill('For Friday'); await tap('Create');
    await page.getByText('This list is empty').waitFor();
    await until(() => world.lists.length === 2, 'the list is made');
    assert.equal(world.lists[1].privacy, 'private');
    await page.getByRole('button', { name: /^Rainy days/ }).click();
    await page.getByText('Salt Roads').waitFor();
    // Private: a friend sees nothing. Shared: a friend sees it without an account.
    const friend = await start(browser, { world });
    await friend.page.goto(BASE + '/movies?list=900');
    await friend.page.getByText('isn\u2019t shared anymore').waitFor();
    await tap('Share Rainy days'); await shot('share'); await tap('Make a link');
    await page.getByRole('button', { name: 'Send link' }).waitFor();
    assert.equal(world.lists[0].privacy, 'public');
    await friend.page.reload();
    await friend.page.getByRole('heading', { name: 'Rainy days' }).waitFor();
    await friend.page.getByText('By sample').waitFor();
    await friend.shot('friend');
    await friend.page.getByText('Salt Roads').click();
    await friend.page.getByRole('link', { name: /IMDb/ }).waitFor();
    assert.equal(await friend.page.locator('#detail button:not(.close)').count(), 0);
    await tap('Stop sharing');
    await until(() => world.lists[0].privacy === 'private', 'sharing stops');
    await tap('Close');
    await friend.ctx.close();
    // Three is this account's limit.
    await tap('New list'); await page.getByLabel('List name').fill('Third'); await page.keyboard.press('Enter');
    await until(() => world.lists.length === 3, 'the third list');
    await page.getByText('This list is empty').waitFor();
    await tap('New list'); await page.getByText('allows 3 lists').waitFor();
    await tap('Delete Third'); await tap('Delete list');
    await until(() => world.lists.length === 2, 'the list is deleted');
    await t.ctx.close();
  },
  async 'anime'(browser) {
    const t = await start(browser), { page, world, tap, shot } = t, detail = page.locator('#detail');
    await page.goto(BASE + '/movies');
    await signInAni(t);
    await page.getByText('Episode 4 of 12').waitFor();
    await shot('anime');
    await tap(/^Watched Episode 4/);
    await page.getByText('Episode 5 of 12').waitFor();
    await until(() => world.ani[101].progress === 4, 'progress is sent');
    assert.deepEqual(world.ani[101].l, ['Cosy']);   // its lists survive
    await tap('Undo'); await until(() => world.ani[101].progress === 3, 'undo');
    // Details: the description is text, never code.
    await page.getByText('Hoshi no Michi').click();
    await page.getByText('A gentle story.').waitFor();
    assert.equal(await page.evaluate(() => window.bad), undefined);
    await shot('anime-detail');
    await tap('Episode 12', { exact: true });
    await until(() => world.ani[101].status === 'COMPLETED' && world.ani[101].progress === 12, 'finished');
    await tap('8 out of 10'); await until(() => world.ani[101].score === 8, 'score');
    await tap('Close');
    // By its English name. A list adds it without putting it on the watchlist.
    await page.fill('#q', 'blue w');
    await page.getByText('Ao no Kaze').click();
    await detail.getByRole('button', { name: 'Cosy' }).click();
    await until(() => world.ani[102]?.l.includes('Cosy'), 'in the list');
    assert.equal(world.ani[102].hidden, true);
    assert.equal(await detail.getByRole('button', { name: 'Watchlist' }).getAttribute('aria-pressed'), 'false');
    await detail.getByRole('button', { name: 'Cosy' }).click();
    await until(() => !world.ani[102], 'nothing left behind');
    // Still airing: no +1 past the last episode shown.
    await tap('Close'); await page.fill('#q', 'mirai');
    await page.getByText('Mirai Express').click();
    await tap('Episode 7', { exact: true }); await until(() => world.ani[104]?.progress === 7, 'episode 7');
    assert.equal(await detail.getByRole('button', { name: /\+1/ }).count(), 0);
    await tap('Close'); await tap('Clear search');
    await page.getByText(/Episode 8 in 3 days/).waitFor();
    // A new list, and the friend's page.
    await tap('New list'); await page.getByLabel('List name').fill('Gifts'); await tap('Create');
    await until(() => world.aniLists.includes('Gifts'), 'the list');
    assert.deepEqual(world.aniLists, ['Cosy', 'Gifts']);
    const friend = await start(browser, { world });
    await friend.page.goto(BASE + '/movies?anime=sample&name=Cosy');
    await friend.page.getByRole('heading', { name: 'Cosy' }).waitFor();
    await friend.page.getByText('Path of Stars').waitFor();
    await friend.ctx.close();
    await t.ctx.close();
  },
  async 'kept on the phone, and kept up to date'(browser) {
    const t = await start(browser), { page, world } = t;
    await signIn(t);
    await until(() => page.evaluate(() => new Promise(r => { const q = indexedDB.open('movies', 1); q.onsuccess = () => { const g = q.result.transaction('kv').objectStore('kv').get('lib.t'); g.onsuccess = () => { q.result.close(); r(!!g.result); }; }; })), 'the library is kept');
    await page.waitForTimeout(300);
    // Opening again: what was saved shows before Trakt answers, and posters aren't downloaded twice.
    world.log.length = 0; world.delay = 1200;
    await page.reload();
    await page.getByText('Breaking Tide').waitFor({ timeout: 1000 });
    await until(() => world.log.includes('GET /sync/last_activities'), 'asks what changed');
    await page.waitForTimeout(1600); world.delay = 0;
    assert.deepEqual(world.log.filter(l => /\/sync\/watch|\/lists/.test(l)), [], 'nothing changed, so nothing is fetched');
    assert.equal(world.log.filter(l => l.includes('/shows/21/thumb')).length, 0);
    // Another app adds an episode: it appears on coming back.
    world.eps[21].push('1x3'); world.stamp++;
    await page.reload();
    await page.getByText('S1 E4').waitFor();
    // An old sign-in is renewed without asking, once, even with many requests at the same time.
    world.access = 'expired';
    world.stamp++;
    await page.reload();
    await until(() => world.refreshes === 1, 'renewed');
    await until(() => page.evaluate(() => JSON.parse(localStorage['movies.trakt']).r === 'refresh-2'), 'the new one is kept');
    // Signing out leaves nothing behind.
    await page.getByRole('button', { name: 'Accounts' }).click();
    await page.getByRole('button', { name: 'Sign out' }).click();
    await until(() => world.revoked === 'access-2', 'Trakt is told');
    await page.getByRole('button', { name: 'Close' }).click();
    await page.getByText('Trending now').waitFor();
    assert.equal(await page.evaluate(() => localStorage['movies.trakt'] || ''), '');
    await t.ctx.close();
  },
  async 'dark'(browser) {
    const t = await start(browser, { dark: true }), { page, shot } = t;
    await signIn(t); await shot('watching');
    await page.getByText('Breaking Tide').click(); await page.getByText('Episodes · 2 of 6').waitFor(); await shot('show');
    await page.getByRole('button', { name: 'Close' }).click();
    await page.fill('#q', 'har'); await page.waitForTimeout(700); await shot('search');
    await t.ctx.close();
  },
  async 'fits small phones'(browser) {
    const t = await start(browser), { page } = t;
    await page.setViewportSize({ width: 320, height: 568 });
    await signIn(t);
    const wide = () => page.evaluate(() => [document.documentElement, document.querySelector('#detail')].some(e => e.scrollWidth > e.clientWidth && e.clientWidth));
    assert(!await wide());
    await page.getByText('Breaking Tide').click(); await page.getByText('Episodes · 2 of 6').waitFor();
    assert(!await wide());
    const small = await page.evaluate(() => [...document.querySelectorAll('button, a')].filter(b => b.offsetParent && b.getBoundingClientRect().height < 43.5).map(b => b.textContent));
    assert.deepEqual(small, []);
    await t.ctx.close();
  },
};

(async () => {
  const browser = await chromium.launch(), only = process.argv[2];
  // They don't share anything, so they run together.
  const results = await Promise.allSettled(Object.entries(checks).filter(([n]) => !only || n.includes(only)).map(async ([name, run]) => { try { await run(browser); } catch (e) { e.message = name + ': ' + e.message; throw e; } }));
  await browser.close();
  const bad = results.filter(r => r.status === 'rejected').map(r => r.reason);
  for (const e of bad) console.error(e.stack.split('\n').filter(l => !/node_modules|node:internal/.test(l)).slice(0, 14).join('\n') + '\n');
  assert.deepEqual(problems, []);
  if (bad.length) process.exit(1);
  console.log('Movies: all checks passed');
})().catch(e => { console.error(e); process.exit(1); });
