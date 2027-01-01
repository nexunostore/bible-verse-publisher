// Posts anything new on scripturelearning.org to Bluesky and Telegram.
// Run by .github/workflows/social-posts.yml. (Pinterest reads the site's feed by itself.)
//
//  * It reads https://scripturelearning.org/feed.json and posts pages it has not posted before, oldest first.
//  * What was posted is remembered in posted.json on a separate branch, "social-state". Your main branch is never touched.
//  * The first time a service is used, only the newest page is posted; everything older is marked as already done.
//  * A page is posted once per service. Editing, replacing or relabelling it does not post it again.
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync } = require('child_process');

const env = (k, d = '') => String(process.env[k] || d).trim();
const SITE = env('SITE_URL', 'https://scripturelearning.org').replace(/\/+$/, '');
const DRY = env('DRY_RUN') === 'true';
const MAX = parseInt(env('MAX_PER_RUN'), 10) || 4;                 // at most this many pages per service each run; the rest wait for the next run
const BSKY = env('BLUESKY_API', 'https://bsky.social'), TG = env('TELEGRAM_API', 'https://api.telegram.org'), GH = env('GITHUB_API_URL', 'https://api.github.com');
const TAGS = { devotion: ['Bible', 'Devotional'], question: ['Bible', 'BibleStudy'] };   // hashtags on Bluesky
const secrets = [env('BLUESKY_APP_PASSWORD'), env('TELEGRAM_BOT_TOKEN')].filter(Boolean);
const safe = (s) => secrets.reduce((t, x) => t.split(x).join('***'), String(s));
const log = (s) => console.log(safe(s)), problem = (s) => console.log('::error::' + safe(s).replace(/\r?\n/g, ' '));
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const RETRY = (env('RETRY_MS') || '5000,15000,30000').split(',').map(Number);      // how long to wait before each new try
// Errors that mean the connection was never made, so nothing can have been posted and trying again is always safe.
const NEVER_SENT = ['ENOTFOUND', 'EAI_AGAIN', 'ECONNREFUSED', 'ENETUNREACH', 'EHOSTUNREACH', 'UND_ERR_CONNECT_TIMEOUT'];
async function go(url, o = {}) {
  for (let n = 0; ; n++) {
    try { return await fetch(url, { signal: AbortSignal.timeout(60000), ...o }); } catch (e) {
      const c = e.cause || {}, codes = [c.code, ...(c.errors || []).map((x) => x.code)].filter(Boolean), why = codes[0] || c.message || e.name;
      const safeAgain = !o.method || o.method === 'GET' || (codes.length > 0 && codes.every((x) => NEVER_SENT.includes(x)));
      if (safeAgain && n < RETRY.length) { log('  Connection problem (' + why + '), trying again...'); await wait(RETRY[n]); continue; }
      const err = new Error('the connection failed (' + why + ')'); err.network = true; throw err;
    }
  }
}

const seg = new Intl.Segmenter('en', { granularity: 'grapheme' }), len = (s) => [...seg.segment(s)].length;
function clip(s, n) {
  if (len(s) <= n) return s;
  const c = [...seg.segment(s)].slice(0, Math.max(0, n - 1)).map((x) => x.segment).join(''), i = c.lastIndexOf(' ');
  return (i > c.length * 0.6 ? c.slice(0, i) : c).replace(/[\s,;:.\-]+$/, '') + '\u2026';
}

// ---------- the memory of what was posted ----------
const REPO = env('GITHUB_REPOSITORY'), BRANCH = 'social-state', FILE = 'posted.json';
async function gh(method, p, body, okMissing) {
  const r = await go(GH + '/repos/' + REPO + p, { method, headers: { Authorization: 'Bearer ' + env('GITHUB_TOKEN'), Accept: 'application/vnd.github+json', 'User-Agent': 'social-post', 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) });
  if (r.status === 404 && okMissing) return null;
  if (!r.ok) throw new Error('GitHub answered ' + r.status + ' for ' + method + ' ' + p + ': ' + (await r.text()).slice(0, 200));
  return r.json();
}
let fileSha = null;
async function loadState() {
  if (!(await gh('GET', '/git/ref/heads/' + BRANCH, null, true))) return {};
  const f = await gh('GET', '/git/trees/' + BRANCH), e = f.tree.find((x) => x.path === FILE);
  if (!e) return {};
  fileSha = e.sha;
  return JSON.parse(Buffer.from((await gh('GET', '/git/blobs/' + e.sha)).content, 'base64').toString('utf8'));
}
async function saveState(state) {
  const text = JSON.stringify(state, null, 1) + '\n';
  if (!(await gh('GET', '/git/ref/heads/' + BRANCH, null, true))) {
    const tree = await gh('POST', '/git/trees', { tree: [{ path: FILE, mode: '100644', type: 'blob', content: text }] });
    const commit = await gh('POST', '/git/commits', { message: 'Remember social posts', tree: tree.sha, parents: [] });
    await gh('POST', '/git/refs', { ref: 'refs/heads/' + BRANCH, sha: commit.sha });
    fileSha = tree.tree.find((x) => x.path === FILE).sha;
    return;
  }
  const r = await gh('PUT', '/contents/' + FILE, { message: 'Remember social posts', content: Buffer.from(text).toString('base64'), branch: BRANCH, ...(fileSha ? { sha: fileSha } : {}) });
  fileSha = r.content.sha;
}

// ---------- pictures: always a JPEG small enough for both services ----------
let sharp;
function getSharp() {
  if (sharp !== undefined) return sharp;
  const dir = path.join(env('RUNNER_TEMP') || os.tmpdir(), 'social-sharp');
  try {
    if (!fs.existsSync(path.join(dir, 'node_modules', 'sharp'))) { fs.mkdirSync(dir, { recursive: true }); execFileSync('npm', ['install', '--prefix', dir, '--no-audit', '--no-fund', 'sharp@0.34'], { stdio: 'ignore', timeout: 120000 }); }
    sharp = require(path.join(dir, 'node_modules', 'sharp'));
  } catch (e) { log('Could not prepare the picture tool (' + e.message + ').'); sharp = null; }
  return sharp;
}
const pics = {};
async function picture(url) {
  if (!url) return null;
  if (url in pics) return pics[url];
  let out = null;
  try {
    const r = await go(url); if (!r.ok) throw new Error('answer ' + r.status);
    const raw = Buffer.from(await r.arrayBuffer()), isJpg = raw[0] === 0xff && raw[1] === 0xd8, isPng = raw[0] === 0x89 && raw[1] === 0x50;
    const LIMIT = 950000;
    if ((isJpg || isPng) && raw.length <= LIMIT) out = { data: raw, type: isJpg ? 'image/jpeg' : 'image/png' };
    else if (getSharp()) for (const [w, q] of [[1600, 84], [1200, 78], [900, 70]]) {
      const b = await sharp(raw).rotate().resize({ width: w, withoutEnlargement: true }).flatten({ background: '#fff' }).jpeg({ quality: q }).toBuffer();
      if (b.length <= LIMIT) { out = { data: b, type: 'image/jpeg' }; break; }
    }
  } catch (e) { log('  Picture skipped (' + e.message + '): ' + url); }
  return (pics[url] = out);
}

// ---------- Bluesky ----------
function bluesky() {
  const id = env('BLUESKY_HANDLE').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').replace(/^@/, ''), pw = env('BLUESKY_APP_PASSWORD');
  if (!id || !pw) return null;
  let s = null;
  const call = async (name, body, type) => {
    const r = await go(BSKY + '/xrpc/' + name, { method: 'POST', headers: { 'Content-Type': type || 'application/json', ...(s ? { Authorization: 'Bearer ' + s.accessJwt } : {}) }, body: type ? body : JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error('Bluesky answered ' + r.status + ' ' + (j.message || j.error || '') + (r.status === 401 && !s ? ' (check BLUESKY_HANDLE and BLUESKY_APP_PASSWORD)' : ''));
    return j;
  };
  const signIn = async () => { if (!s) s = await call('com.atproto.server.createSession', { identifier: id, password: pw }); };
  return { key: 'bluesky', name: 'Bluesky', check: signIn, async post(p) {
    await signIn();
    const tags = TAGS[p.kind] || TAGS.devotion, tail = tags.map((t) => '#' + t).join(' ');
    const title = clip(p.title, 180), room = 300 - len(title) - len(tail) - 4;
    const text = title + (p.summary && room > 40 ? '\n\n' + clip(p.summary, room) : '') + '\n\n' + tail;
    let at = Buffer.byteLength(text.slice(0, text.length - tail.length));
    const facets = tags.map((t) => { const n = Buffer.byteLength('#' + t), f = { index: { byteStart: at, byteEnd: at + n }, features: [{ $type: 'app.bsky.richtext.facet#tag', tag: t }] }; at += n + 1; return f; });
    const external = { uri: p.url, title: p.title, description: p.summary || '' }, pic = await picture(p.image);
    if (pic) external.thumb = (await call('com.atproto.repo.uploadBlob', pic.data, pic.type)).blob;
    const r = await call('com.atproto.repo.createRecord', { repo: s.did, collection: 'app.bsky.feed.post', record: { $type: 'app.bsky.feed.post', text, facets, langs: ['en'], createdAt: new Date().toISOString(), embed: { $type: 'app.bsky.embed.external', external } } });
    return r.uri;
  } };
}

// ---------- Telegram ----------
function telegram() {
  const token = env('TELEGRAM_BOT_TOKEN'); let chat = env('TELEGRAM_CHANNEL').replace(/^(https?:\/\/)?t\.me\//i, '');
  if (!token || !chat) return null;
  if (!/^(@|-?\d+$)/.test(chat)) chat = '@' + chat;
  const h = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const call = async (name, fields, pic) => {
    const fd = new FormData(); Object.entries({ chat_id: chat, ...fields }).forEach(([k, v]) => fd.append(k, v));
    if (pic) fd.append('photo', new Blob([pic.data], { type: pic.type }), pic.type === 'image/png' ? 'picture.png' : 'picture.jpg');
    const r = await go(TG + '/bot' + token + '/' + name, { method: 'POST', body: fd }), j = await r.json().catch(() => ({}));
    if (!j.ok) { const e = new Error('Telegram answered ' + r.status + ' ' + (j.description || '') + (r.status === 401 || r.status === 404 ? ' (check TELEGRAM_BOT_TOKEN)' : /chat not found/i.test(j.description || '') ? ' (check TELEGRAM_CHANNEL)' : '')); e.refused = r.status === 400; throw e; }
    return j.result;
  };
  // Was it posted after all? Looks at the channel's public page, so a lost reply never leads to a second copy.
  const arrived = async (p) => { const r = await go(env('TELEGRAM_WEB', 'https://t.me') + '/s/' + chat.replace(/^@/, '') + '?t=' + Date.now()); if (!r.ok) throw new Error('could not check the channel'); const t = await r.text(); return t.includes(p.url + '"') ? 'seen' : t.includes('tgme_channel_info') ? '' : 'unknown'; };
  return { key: 'telegram', name: 'Telegram', check: () => call('getChat', {}), async post(p) {
    for (let n = 0; ; n++) {
      try { return await this.send(p); } catch (e) {
        if (!e.network || n >= RETRY.length) throw e;
        log('  Telegram: ' + e.message + '. Checking the channel before trying again...'); await wait(RETRY[n]);
        const seen = await arrived(p).catch(() => 'unknown');
        if (seen === 'seen') return 'found in channel';
        if (seen) throw e;                                          // cannot tell: leave it for the next run
      }
    }
  }, async send(p) {
    const label = p.kind === 'question' ? 'Read the answer' : 'Read the devotion';
    const text = '<b>' + h(clip(p.title, 250)) + '</b>' + (p.summary ? '\n\n' + h(clip(p.summary, 600)) : '') + '\n\n<a href="' + h(p.url).replace(/"/g, '&quot;') + '">' + label + '</a>';
    const pic = await picture(p.image);
    if (pic) { try { return (await call('sendPhoto', { caption: text, parse_mode: 'HTML' }, pic)).message_id; } catch (e) { if (!e.refused || !/photo|image/i.test(e.message)) throw e; log('  Telegram did not accept the picture; sending text only.'); } }
    return (await call('sendMessage', { text, parse_mode: 'HTML' })).message_id;
  } };
}

(async () => {
  const r = await go(SITE + '/feed.json?t=' + Date.now(), { headers: { 'User-Agent': 'ScriptureLearning-social-post' } });
  if (!r.ok) throw new Error(SITE + '/feed.json answered ' + r.status + (r.status === 404 ? '. Has the website update been synced to the live site?' : r.status === 403 ? '. Cloudflare may be blocking GitHub.' : ''));
  let feed; try { feed = await r.json(); } catch (e) { throw new Error('The site did not send a proper list (feed.json). Nothing was posted.'); }
  const pages = (feed.items || []).map((i) => ({ id: new URL(i.url).pathname, url: i.url, title: i.title, summary: i.summary || '', image: i.image, date: i.date_published, kind: (i.tags || [])[0] })).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  if (!pages.length) throw new Error('The site\'s list is empty. Nothing was posted.');
  log(pages.length + ' pages on the site.' + (DRY ? ' TEST RUN: nothing will be posted.' : ''));

  const state = await loadState();                                  // if this fails we stop, so nothing is ever posted twice
  let failed = 0, active = 0;
  for (const [svc, name] of [[bluesky(), 'Bluesky'], [telegram(), 'Telegram']]) {
    if (!svc) { log(name + ': not set up yet (its two secrets are missing), skipped.'); continue; }
    active++;
    try {
      await svc.check();
      const mem = state[svc.key], first = !mem, done = mem || Object.fromEntries(pages.slice(0, -1).map((p) => [p.id, 'before']));
      const todo = pages.filter((p) => !(p.id in done));
      log(name + ': connected. ' + (first ? 'First run, so only the newest page will be posted.' : todo.length + ' new.'));
      if (DRY) { todo.slice(0, MAX).forEach((p) => log('  Would post: ' + p.title + '  ' + p.url)); continue; }
      if (first) { state[svc.key] = done; await saveState(state); }
      for (const p of todo.slice(0, MAX)) {
        const ref = await svc.post(p);
        done[p.id] = new Date().toISOString().slice(0, 19) + 'Z ' + ref;
        await saveState(state);
        log('  Posted: ' + p.title);
        await new Promise((ok) => setTimeout(ok, parseInt(env('PAUSE_MS'), 10) || 3000));
      }
      if (todo.length > MAX) log('  ' + (todo.length - MAX) + ' more will go out on the next run.');
    } catch (e) { failed++; problem(name + ': ' + e.message); }
  }
  if (!active) { problem('No service is set up. Add the Bluesky and Telegram secrets in GitHub.'); failed++; }
  if (DRY) console.log('::notice::TEST RUN: nothing was posted. Run it again with the test option off to post.');
  if (failed) process.exitCode = 1;
})().catch((e) => { problem(e.message); process.exitCode = 1; });
