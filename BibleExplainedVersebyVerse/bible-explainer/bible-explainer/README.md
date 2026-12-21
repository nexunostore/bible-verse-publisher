# Bible Explainer

Writes a 1–2 sentence plain-English explanation of what every verse in the Bible means, in the same format as `john_explanations.json`:

```json
{ "Genesis 1:1": "…", "Genesis 1:2": "…" }
```

## Setup

You need Node.js 18 or newer and an API key from **OpenAI** or **Anthropic**. The script uses whichever key you set.

```bash
cd bible-explainer
npm install
```

Set your key in the terminal (don't put it in the code):

| | OpenAI | Anthropic |
|---|---|---|
| macOS / Linux | `export OPENAI_API_KEY=sk-...` | `export ANTHROPIC_API_KEY=sk-ant-...` |
| Windows PowerShell | `$env:OPENAI_API_KEY="sk-..."` | `$env:ANTHROPIC_API_KEY="sk-ant-..."` |

If both keys are set, OpenAI is used; add `PROVIDER=anthropic` to switch.

## Run

```bash
node generate.mjs Luke                            # one book -> output/luke_explanations.json + luke_explanations.txt
node generate.mjs Luke Acts "1 Samuel"            # several books (quote names with spaces)
node generate.mjs --mock Luke                     # free dry run, tests everything without the API
node generate.mjs --books Genesis --chapters 1-3  # small paid test: check the quality first
node generate.mjs --skip John                     # all books except John (you already have it)
node generate.mjs                                 # everything
```

Other options:

| Option | What it does |
|---|---|
| `--books "Ruth,1 Samuel"` | Only these books (names as in the Bible: `Song of Solomon`, `1 John`, etc.) |
| `--chapters 5` or `--chapters 1-10` | Only these chapters of the selected books |
| `--skip "John,Psalms"` | Leave these books out |
| `--force` | Redo chapters that are already done |
| `MODEL=...` | Use a different model. Defaults: `gpt-5.6-sol` (OpenAI), `claude-sonnet-5-5` (Anthropic) |
| `PROVIDER=openai` or `anthropic` | Force which service is used |
| `CONCURRENCY=5` | Chapters processed at the same time (default 3; lower it if you hit rate limits) |

## Output

Everything goes into `output/`:

- `output/<book>_explanations.json` and `.txt` — one pair per book, same format as the John files (e.g. `luke_explanations.json`, `1_samuel_explanations.json`)
- `output/bible_explanations.json` — every finished book combined
- `output/chapters/<Book>/<n>.json` — one file per chapter; this is what makes the script resumable

## Good to know

- **It resumes.** If it stops (rate limit, network, Ctrl+C), run the same command again; finished chapters are skipped.
- **Every verse is checked.** If a reply is missing a verse, that chapter is retried (up to 4 times). Anything still failing is listed at the end; just run again.
- **Psalms** references are written as `Psalm 23:1`. Change `REF_NAME` at the top of `generate.mjs` if you prefer otherwise.
- **Source text:** the public-domain KJV from github.com/thiagobodruk/bible, downloaded once into `data/`. Verse numbering matches the KJV (31,102 verses, 1,189 chapters). The verse text is only sent to the model for context; it is not written to your output.
- **Cost and time:** 1,189 API calls in total. Do a test run on a few chapters, check the usage in your OpenAI or Anthropic dashboard, and multiply up before running everything.
- **Style:** the instructions and examples are in `SYSTEM` near the top of `generate.mjs`. Edit them there to change tone or length.
