// Puts one devotion on the new Node site (run by the GitHub workflow AFTER the WordPress steps).
//   node scripts/node-site-publish.js publish    needs post.json (+ categories.txt) made by the workflow, FILE=<path of the .txt>
//   node scripts/node-site-publish.js remove     needs SLUG=<slug>
// It makes the narration with OpenAI, then sends the devotion, picture and audio to the server over SSH.
// Settings come from GitHub: secrets NODE_SITE_SSH_KEY and OPENAI_API_KEY, variable NODE_SITE_HOST.
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const APP = '/var/www/scripture';
const HOST = process.env.NODE_SITE_HOST, USER = process.env.NODE_SITE_USER || 'ubuntu';
const mode = process.argv[2] || 'publish';

function fail(msg) { console.log('::error::New site: ' + msg); process.exit(1); }
if (!HOST) fail('the GitHub variable NODE_SITE_HOST is not set.');
if (!process.env.NODE_SITE_SSH_KEY) fail('the GitHub secret NODE_SITE_SSH_KEY is not set.');

// ---- SSH helpers ----
const keyFile = path.join(os.tmpdir(), 'nodesite_key');
fs.writeFileSync(keyFile, process.env.NODE_SITE_SSH_KEY.replace(/\r/g, '').trim() + '\n', { mode: 0o600 });
const sshArgs = ['-i', keyFile, '-o', 'StrictHostKeyChecking=accept-new', '-o', 'ConnectTimeout=20', '-o', 'ServerAliveInterval=20'];
const ssh = (cmd, input) => execFileSync('ssh', [...sshArgs, USER + '@' + HOST, cmd], { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'] });

// ---- helpers copied from the site so the file is read exactly the same way ----
const one = (s) => String(s == null ? '' : s).replace(/\s*[\r\n]+\s*/g, ' ').trim();
const hashOf = (title, content) => crypto.createHash('sha1').update(title + '\n' + content).digest('hex').slice(0, 12);
const HEAD = ['title', 'date', 'bookSlug', 'chapter', 'categories', 'excerpt', 'link', 'id', 'slug', 'modified_gmt', 'image', 'imageAlt', 'audio', 'audioChecked', 'remoteImage', 'synchash'];
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”' };
const decode = (s) => String(s || '').replace(/&#(\d+);/g, (m, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&([a-z]+);/gi, (m, n) => (entities[n.toLowerCase()] !== undefined ? entities[n.toLowerCase()] : m));
const plain = (html) => decode(String(html || '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
const READING = /<(p|div|span|small)\b[^>]*>(?:\s*<(?:em|strong|i|b|span|small)\b[^>]*>)*\s*[^<\w]{0,4}\s*(?:(?:estimated\s+)?read(?:ing)?\s+time\s*:?\s*(?:<\/(?:em|strong|i|b|span)>\s*)?(?:about\s*|~\s*)?\d+\s*(?:-\s*\d+\s*)?min(?:ute)?s?|\d+\s*(?:-\s*\d+\s*)?min(?:ute)?s?\s+read)\s*\.?\s*(?:<\/(?:em|strong|i|b|span|small)>\s*)*<\/\1>\s*/gi;
function clean(html) {
  return String(html || '').replace(READING, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<(iframe|object|embed|form)\b[\s\S]*?(<\/\1>|\/>)/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1=$2#$2');
}

function splitText(t, max = 3800) {
  const parts = []; let cur = '';
  t.split(/(?<=[.!?;:])\s+/).forEach((sent) => {
    while (sent.length > max) { if (cur) { parts.push(cur); cur = ''; } parts.push(sent.slice(0, max)); sent = sent.slice(max); }
    if (cur && (cur + ' ' + sent).length > max) { parts.push(cur); cur = sent; } else cur = cur ? cur + ' ' + sent : sent;
  });
  if (cur) parts.push(cur);
  return parts;
}

async function makeAudio(text, dest) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) { console.log('::warning::New site: no OPENAI_API_KEY secret, so this devotion has no audio.'); return false; }
  const model = process.env.OPENAI_TTS_MODEL || 'tts-1', voice = process.env.OPENAI_TTS_VOICE || 'onyx', speed = parseFloat(process.env.OPENAI_TTS_SPEED || '0.85') || 1;
  if (text.length > 30000) { console.log('::warning::New site: the devotion is too long for audio (over 30,000 characters).'); return false; }
  const bufs = [];
  for (const part of splitText(text)) {
    const body = { model, voice, input: part, response_format: 'mp3' };
    if (/^tts-1/.test(model)) body.speed = speed;
    let ok = false;
    for (let attempt = 1; attempt <= 3 && !ok; attempt++) {
      const r = await fetch((process.env.OPENAI_BASE_URL || 'https://api.openai.com').replace(/\/+$/, '') + '/v1/audio/speech', { method: 'POST', headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(180000) });
      if (r.ok) { bufs.push(Buffer.from(await r.arrayBuffer())); ok = true; }
      else if (attempt === 3 || (r.status >= 400 && r.status < 500 && r.status !== 429)) { let m = ''; try { m = (await r.json()).error.message; } catch (e) { /* none */ } console.log('::warning::New site: OpenAI could not make the audio (' + r.status + ' ' + m + '). The devotion is published without audio.'); return false; }
      else await new Promise((res) => setTimeout(res, 4000 * attempt));
    }
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, Buffer.concat(bufs));
  return true;
}

async function publish() {
  const post = JSON.parse(fs.readFileSync('post.json', 'utf8'));
  const file = process.env.FILE || '';
  let cats = []; try { cats = fs.readFileSync('categories.txt', 'utf8').split(/[,\n]/).map((c) => c.trim()).filter(Boolean); } catch (e) { /* none */ }
  const slug = post.slug, title = post.title;
  const content = clean(post.content).replace(/^\s+|\s+$/g, '');
  const m = /^(.+?)-sg-chapter-(\d+)(?:-\d+)?$/.exec(slug);
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'devo-'));
  const rel = [];

  // picture next to the .txt
  let image = '';
  for (const ext of ['jpg', 'jpeg', 'png', 'webp']) {
    const cand = file.replace(/\.txt$/i, '.' + ext);
    if (file && fs.existsSync(cand)) { const name = slug + '.' + ext; fs.mkdirSync(path.join(out, 'public/devotion-img'), { recursive: true }); fs.copyFileSync(cand, path.join(out, 'public/devotion-img', name)); image = '/devotion-img/' + name; rel.push('public/devotion-img/' + name); break; }
  }
  // narration
  let audio = '';
  const text = title + '. ' + plain(content);
  if (await makeAudio(text, path.join(out, 'public/devotion-audio', slug + '.mp3'))) { audio = '/devotion-audio/' + slug + '.mp3'; rel.push('public/devotion-audio/' + slug + '.mp3'); }

  const excerpt = plain(post.excerpt || '') || plain(content).slice(0, 220);
  const p = { title, date: new Date().toISOString().slice(0, 19), bookSlug: m ? m[1] : '', chapter: m ? +m[2] : 0, categories: cats.join(' | '), excerpt, link: '', id: Math.floor(Date.now() / 1000), slug, modified_gmt: '', image, imageAlt: title, audio, audioChecked: '', remoteImage: '', synchash: hashOf(title, content) };
  const txt = HEAD.map((k) => k + ': ' + one(p[k])).join('\n') + '\n---\n' + content + '\n';
  fs.mkdirSync(path.join(out, 'data/devotions'), { recursive: true });
  fs.writeFileSync(path.join(out, 'data/devotions', slug + '.txt'), txt);
  rel.push('data/devotions/' + slug + '.txt');   // the text file goes last so the page only appears once its picture and audio are there
  const ordered = [...rel.filter((r) => !r.startsWith('data/')), ...rel.filter((r) => r.startsWith('data/'))];

  const tar = execFileSync('tar', ['-cf', '-', '-C', out, ...ordered], { maxBuffer: 1 << 30 });
  ssh('mkdir -p ' + APP + ' && tar -xf - -C ' + APP, tar);
  console.log('New site: published ' + slug + (audio ? ' with audio' : ' without audio') + (image ? ' and picture' : ' (no picture)') + '.');
}

function remove() {
  const slug = (process.env.SLUG || '').replace(/[^a-zA-Z0-9._-]/g, '');
  if (!slug) fail('no devotion name given.');
  ssh('cd ' + APP + ' && rm -f data/devotions/' + slug + '.txt public/devotion-audio/' + slug + '.mp3 public/devotion-img/' + slug + '.jpg public/devotion-img/' + slug + '.jpeg public/devotion-img/' + slug + '.png public/devotion-img/' + slug + '.webp');
  console.log('New site: removed ' + slug + '.');
}

(async () => { try { if (mode === 'remove') remove(); else await publish(); } catch (e) { fail(e.message); } finally { try { fs.unlinkSync(keyFile); } catch (e) { /* ok */ } } })();
