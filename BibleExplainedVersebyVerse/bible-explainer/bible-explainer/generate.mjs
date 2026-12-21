#!/usr/bin/env node
// Bible verse explainer: writes a 1–2 sentence plain-English explanation of what
// every verse MEANS, one chapter per API call, in the same format as john_explanations.json:
//   { "John 1:1": "…", "John 1:2": "…" }
//
// Usage:
//   node generate.mjs Luke                           # one book -> output/luke_explanations.json + .txt
//   node generate.mjs Luke Acts "1 Samuel"           # several books
//   node generate.mjs                                # every book
//   node generate.mjs --books "Genesis,Ruth"         # only these books
//   node generate.mjs --books Genesis --chapters 1-3 # quick test run
//   node generate.mjs --skip John                   # everything except John
//   node generate.mjs --mock                         # test the pipeline without calling the API
//
// Env: OPENAI_API_KEY or ANTHROPIC_API_KEY (one is required unless --mock),
//      PROVIDER (openai | anthropic, picked from the key you set), MODEL, CONCURRENCY

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const KJV_URL = "https://raw.githubusercontent.com/thiagobodruk/bible/master/json/en_kjv.json";
const PROVIDER = (
  process.env.PROVIDER || (process.env.OPENAI_API_KEY ? "openai" : "anthropic")
).toLowerCase();
const DEFAULT_MODEL = { openai: "gpt-5.6-sol", anthropic: "claude-sonnet-5-5" };
const MODEL = process.env.MODEL || DEFAULT_MODEL[PROVIDER];
const CONCURRENCY = Number(process.env.CONCURRENCY || 3);
const MAX_ATTEMPTS = 4;

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(ROOT, "data");
const OUT_DIR = path.join(ROOT, "output");
const CACHE_DIR = path.join(OUT_DIR, "chapters");

// Name used in the verse reference. Everything else uses the book's own name.
const REF_NAME = { Psalms: "Psalm" };

// ---------- args ----------
const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const MOCK = args.includes("--mock");
const FORCE = args.includes("--force");
// Book names can be given plainly (node generate.mjs Luke "1 Samuel") or with --books "Luke,Acts"
const FLAGS_WITH_VALUE = ["--books", "--chapters", "--skip"];
const positional = args.filter((a, i) => !a.startsWith("--") && !FLAGS_WITH_VALUE.includes(args[i - 1]));
const listed = [...(opt("--books")?.split(",") || []), ...positional].map((s) => s.trim().toLowerCase()).filter(Boolean);
const onlyBooks = listed.length ? listed : undefined;
const skipBooks = (opt("--skip") || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
const chapterRange = opt("--chapters"); // e.g. "1-3" or "5"

// ---------- prompt ----------
const SYSTEM = `You write short Bible verse explanations for a website.

For every verse, write 1 or 2 sentences in plain, everyday English that explain what the verse MEANS: why it matters, what it shows about God, people or the story, or what the reader should take from it.

Rules:
- Do NOT just restate or paraphrase the verse. A reader who already read the verse must learn something new.
- For plain story details, explain why the detail matters (what it sets up, what it reveals about someone, or the custom behind it). Don't invent meaning that isn't there.
- Briefly add background when it helps: customs, places, people, or the Old Testament passage being quoted or echoed (e.g. "This recalls Jacob's ladder in Genesis 28").
- For long lists (genealogies, census numbers, tribe boundaries, temple measurements), explain each verse's place and purpose in the list; it's fine to be brief.
- Tone: warm, clear, mainstream Christian reading, no denominational slant, no preaching at the reader. Never start with "This verse".
- If a verse is missing from the earliest manuscripts (e.g. John 5:4, Mark 16:9-20, Acts 8:37, 1 John 5:7 wording), add "(Many of the oldest manuscripts don't include this verse.)" at the end.
- Use straight quotes. Maximum 2 sentences, normally 20 to 50 words.

Examples of the exact style wanted:
John 1:1 → Jesus didn't begin to exist when he was born in Bethlehem; he has always existed and is fully God. John calls him "the Word" because Jesus is how God shows himself to us, the way our words show what we're thinking.
John 1:5 → However much evil, confusion or hopelessness there is in the world, it can't put out Jesus or the truth he brings. Darkness can fight against the light, but it can never win.
John 1:29 → In the Old Testament, lambs were sacrificed to deal with people's sins. John is saying Jesus is the final sacrifice who takes care of everyone's sin once and for all.
John 1:40 → Andrew was one of Jesus' very first followers, and throughout John's Gospel he's the one who keeps bringing others to Jesus.
John 3:14 → In Numbers 21, people bitten by snakes were healed by looking at a bronze snake on a pole; in the same way, people are saved by looking to Jesus on the cross.
John 9:12 → He didn't even know where Jesus was; his faith was only just beginning.
John 11:35 → Jesus already knew he was about to raise Lazarus, but he still cried with the people who were grieving. God cares about our pain and doesn't brush it aside.
John 18:27 → Peter's third denial was immediately followed by the rooster's crow, exactly as Jesus had predicted.
John 19:29 → They lifted sour wine to him on a hyssop branch, the same plant used to spread lamb's blood at the first Passover.

Output format: return ONLY a JSON object, no other text, whose keys are the verse numbers as strings and whose values are the explanations, covering every verse you are given:
{"1": "…", "2": "…"}`;

function userPrompt(book, chapter, verses) {
  const lines = verses.map((t, i) => `${i + 1} ${t}`).join("\n");
  return `${book} chapter ${chapter} (KJV text, ${verses.length} verses). Write an explanation for every verse, 1 to ${verses.length}.\n\n${lines}`;
}

// ---------- helpers ----------
async function loadBible() {
  const file = path.join(DATA_DIR, "kjv.json");
  if (!fs.existsSync(file)) {
    console.log("Downloading KJV text…");
    const res = await fetch(KJV_URL);
    if (!res.ok) throw new Error(`Download failed: ${res.status}`);
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(file, await res.text());
  }
  const raw = fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  return JSON.parse(raw); // [{ name, chapters: [[verse, ...], ...] }, ...]
}

function parseJsonObject(text) {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("no JSON object in reply");
  return JSON.parse(text.slice(start, end + 1));
}

function validate(obj, count) {
  const problems = [];
  for (let v = 1; v <= count; v++) {
    const t = obj[String(v)];
    if (typeof t !== "string" || t.trim().length < 10) problems.push(v);
  }
  return problems;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- API ----------
let callModel; // (system, user) => Promise<string>

async function setupClient() {
  if (MOCK) return;
  if (PROVIDER === "openai") {
    const { default: OpenAI } = await import("openai");
    const client = new OpenAI({ maxRetries: 5, timeout: 10 * 60 * 1000 });
    callModel = async (system, user) => {
      const res = await client.chat.completions.create({
        model: MODEL,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        response_format: { type: "json_object" },
        max_completion_tokens: 20000,
      });
      return res.choices[0]?.message?.content || "";
    };
  } else if (PROVIDER === "anthropic") {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const client = new Anthropic({ maxRetries: 5 });
    callModel = async (system, user) => {
      const msg = await client.messages
        .stream({ model: MODEL, max_tokens: 20000, system, messages: [{ role: "user", content: user }] })
        .finalMessage();
      return msg.content.filter((b) => b.type === "text").map((b) => b.text).join("");
    };
  } else {
    throw new Error(`Unknown PROVIDER "${PROVIDER}" (use openai or anthropic)`);
  }
}

async function explainChapter(book, chapter, verses) {
  if (MOCK) {
    return Object.fromEntries(verses.map((_, i) => [String(i + 1), `Mock explanation for ${book} ${chapter}:${i + 1}.`]));
  }
  let lastErr;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    try {
      const text = await callModel(SYSTEM, userPrompt(book, chapter, verses));
      const obj = parseJsonObject(text);
      const missing = validate(obj, verses.length);
      if (missing.length) throw new Error(`missing/empty verses: ${missing.join(",")}`);
      // keep only expected keys, in order
      return Object.fromEntries(verses.map((_, i) => [String(i + 1), obj[String(i + 1)].trim()]));
    } catch (err) {
      lastErr = err;
      console.warn(`  ${book} ${chapter}: attempt ${attempt} failed (${err.message})`);
      await sleep(2000 * attempt);
    }
  }
  throw new Error(`${book} ${chapter} failed after ${MAX_ATTEMPTS} attempts: ${lastErr?.message}`);
}

// ---------- pipeline ----------
async function runPool(tasks, n) {
  const results = [];
  let i = 0;
  const workers = Array.from({ length: n }, async () => {
    while (i < tasks.length) {
      const idx = i++;
      results[idx] = await tasks[idx]().catch((e) => e);
    }
  });
  await Promise.all(workers);
  return results;
}

function parseRange(spec, max) {
  if (!spec) return [1, max];
  const [a, b] = spec.split("-").map(Number);
  return [Math.max(1, a), Math.min(max, b || a)];
}

function assembleBook(book) {
  const ref = REF_NAME[book.name] || book.name;
  const out = {};
  for (let c = 1; c <= book.chapters.length; c++) {
    const f = path.join(CACHE_DIR, book.name, `${c}.json`);
    if (!fs.existsSync(f)) return null; // book not complete yet
    const ch = JSON.parse(fs.readFileSync(f, "utf8"));
    for (let v = 1; v <= book.chapters[c - 1].length; v++) out[`${ref} ${c}:${v}`] = ch[String(v)];
  }
  const base = path.join(OUT_DIR, `${book.name.toLowerCase().replace(/ /g, "_")}_explanations`);
  fs.writeFileSync(`${base}.json`, JSON.stringify(out, null, 2));
  fs.writeFileSync(`${base}.txt`, Object.entries(out).map(([k, t]) => `${k} — ${t}`).join("\n") + "\n");
  return out;
}

async function main() {
  const keyVar = PROVIDER === "openai" ? "OPENAI_API_KEY" : "ANTHROPIC_API_KEY";
  if (!MOCK && !process.env[keyVar]) {
    console.error(`Set OPENAI_API_KEY or ANTHROPIC_API_KEY first (or use --mock to test).`);
    process.exit(1);
  }
  await setupClient();
  const bible = await loadBible();
  const books = bible.filter(
    (b) => (!onlyBooks || onlyBooks.includes(b.name.toLowerCase())) && !skipBooks.includes(b.name.toLowerCase())
  );
  if (!books.length) throw new Error("No matching books. Use names like \"Genesis\" or \"1 Samuel\".");

  const tasks = [];
  for (const book of books) {
    const [from, to] = parseRange(chapterRange, book.chapters.length);
    for (let c = from; c <= to; c++) {
      const file = path.join(CACHE_DIR, book.name, `${c}.json`);
      if (fs.existsSync(file) && !FORCE) continue; // resume: already done
      tasks.push(async () => {
        const verses = book.chapters[c - 1];
        const result = await explainChapter(book.name, c, verses);
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, JSON.stringify(result, null, 2));
        console.log(`✓ ${book.name} ${c} (${verses.length} verses)`);
      });
    }
  }

  console.log(`Provider: ${PROVIDER} | Model: ${MODEL} | chapters to do: ${tasks.length} | concurrency: ${CONCURRENCY}`);
  const results = await runPool(tasks, CONCURRENCY);
  const failures = results.filter((r) => r instanceof Error);

  // build per-book files and one combined file
  const all = {};
  const incomplete = [];
  for (const book of bible) {
    const out = assembleBook(book);
    if (out) Object.assign(all, out);
    else if (books.includes(book)) incomplete.push(book.name);
  }
  if (Object.keys(all).length) fs.writeFileSync(path.join(OUT_DIR, "bible_explanations.json"), JSON.stringify(all, null, 2));

  console.log(`\nDone. ${Object.keys(all).length} verses written to ${OUT_DIR}`);
  if (incomplete.length) console.log(`Not complete yet (run again to finish): ${incomplete.join(", ")}`);
  if (failures.length) {
    console.log(`${failures.length} chapter(s) failed:`);
    failures.forEach((e) => console.log("  " + e.message));
    process.exitCode = 1;
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
