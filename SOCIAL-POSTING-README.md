# Scripture Learning: Automatic Social Posting

How new pages on https://scripturelearning.org reach Bluesky, Telegram and Pinterest, and what to check if they stop.

Set up: December 30, 2026

**This file contains no passwords or tokens. Keep it that way: the GitHub repository is public.**

---

## 1. How it works

```
Devotions and stories                     Questions
VS Code > GitHub workflow                 Local site > Publish > sync
          |                                      |
          +----------> LIVE WEBSITE <------------+
                            |
             +--------------+----------------+
             |                               |
        /feed.json                 /feed-devotions.xml
             |                     /feed-questions.xml
   GitHub: "Post to                          |
   Social Media"                   Pinterest reads these
             |                     by itself
     Bluesky and Telegram
```

- Everything starts from the **live website**. If a page isn't live, it can't be posted.
- **Bluesky and Telegram** are posted to by a GitHub workflow.
- **Pinterest** is not part of that workflow. It reads two feeds on the website on its own schedule.
- Draft questions are never included in any feed.

---

## 2. Everyday use

| What | How to publish it | When it's posted to Bluesky and Telegram |
|---|---|---|
| Daily devotion | Run **Publish Chapter Study Pictures** | Automatically, after that workflow succeeds |
| Bible story | Run **Pubish Bible Story Pictures** | Automatically, after that workflow succeeds |
| Question | Publish on the local site, then sync to the live site | At the next 3-hour check, or run **Post to Social Media** by hand |

Pinterest usually picks up new pages within 24 hours.

**The 3-hour check** runs at 23 minutes past the hour. In Toronto that is about 1:23, 4:23, 7:23 and 10:23, day and night, and one hour later in summer. GitHub often starts it late or skips some, so a question can wait several hours. Run it by hand to post sooner.

**Running it by hand** (GitHub > Actions > Post to Social Media, or the workflow list in VS Code):

| Test option (`dry_run`) | Result |
|---|---|
| On / `true` | Checks the connections and lists what would be posted. **Posts nothing**, but still ends green. Shown in the run list as "TEST ONLY (nothing posted)". |
| Off / `false` (the default since January 1, 2027) | Posts for real. |

### Rules it follows
- Each page is posted **once** per service. Editing, replacing or relabelling it does not post it again.
- At most **4 pages per service per run**. Any others wait for the next run. Oldest go first.
- If one service fails, the other still posts. The failed one tries again on the next run.
- Removing a page from the website does **not** remove its social posts. Delete those by hand.

---

## 3. Accounts

| Service | Address | Notes |
|---|---|---|
| Website | https://scripturelearning.org | Domain managed in Cloudflare |
| Bluesky | https://bsky.app/profile/scripturelearning.org | Uses the website's domain as its handle |
| Telegram | https://t.me/scripture_learning | Public channel. A bot created with @BotFather posts to it and must stay an administrator with **Post Messages** on |
| Pinterest | "Scripture Learning" business account | Username was `nexunostore` at setup |
| GitHub | https://github.com/nexunostore/bible-verse-publisher | Public repository |

**Pinterest feeds and boards**

| Feed | Board |
|---|---|
| https://scripturelearning.org/feed-devotions.xml | Daily Bible Devotions |
| https://scripturelearning.org/feed-questions.xml | Bible Questions |

Found in Pinterest under **Settings > Import content > RSS > Connect**. Pinterest's help pages call this "Create Pins in bulk".

**Do not delete these from Cloudflare DNS:** the `_atproto` TXT record. It ties the Bluesky handle to the domain. Without it, the handle can stop working and so can posting.

---

## 4. GitHub secrets

In the repository: **Settings > Secrets and variables > Actions**. GitHub never shows a saved value, only lets you replace it.

| Secret | What it holds | Where to get a new one |
|---|---|---|
| `BLUESKY_HANDLE` | `scripturelearning.org` | Not secret, it's the handle |
| `BLUESKY_APP_PASSWORD` | A Bluesky **app password**, not the account password | Bluesky > Settings > Privacy and security > App passwords |
| `TELEGRAM_BOT_TOKEN` | The bot's token | @BotFather in Telegram |
| `TELEGRAM_CHANNEL` | `scripture_learning` (works with or without an @) | Channel > Edit > Channel type |

**If a password or token leaks**
- Bluesky: delete the app password, create a new one, update the secret.
- Telegram: send `/revoke` to @BotFather, then update the secret with the new token.

---

## 5. Files

### Website (`D:\Node Site\scripture-archive\scripture-archive`)

| File | Status | Purpose |
|---|---|---|
| `tools/feeds.js` | New | Makes the feeds and the title pictures |
| `tools/card-font.json` | New | Letter shapes for the title pictures, so the server needs no fonts |
| `tools/card-font-LICENSE.txt` | New | License for that font (EB Garamond) |
| `server.js` | Changed | One added line (plus a comment) that loads `tools/feeds.js` |
| `tools/seo.js` | Changed | One added line that gives shared question links their title picture |
| `data/cache/cards/` | Made automatically | Saved title pictures. Safe to delete; they are made again |

Added to `server.js`:

```js
require('./tools/feeds')(app, { devotions: () => devotions().list, questions: () => questions().list });
```

Added to `tools/seo.js`, in the question section:

```js
if (o.q.slug && o.q.status !== 'draft') out.image = base + '/card/questions/' + encodeURIComponent(o.q.slug) + '-wide.png';
```

### GitHub (`D:\GITHUB_SITE\bible-verse-publisher`)

| File | Purpose |
|---|---|
| `.github/workflows/social-posts.yml` | The "Post to Social Media" workflow: when it runs and which secrets it uses |
| `scripts/social-post.js` | Does the posting |
| `posted.json`, on the **`social-state` branch** | The list of what has already been posted |

The two publishing workflows were not changed.

**Do not merge or delete the `social-state` branch.** Without it, the workflow forgets what it posted. The next run would then act like a first run: it posts only the newest page again and marks everything else as done.

**Do not rename the publishing workflows** without updating `social-posts.yml`. The names must match exactly, including the spelling "Pubish Bible Story Pictures".

---

## 6. Website addresses to check

| Address | What you should see |
|---|---|
| https://scripturelearning.org/feed.xml | Everything: devotions, stories and questions |
| https://scripturelearning.org/feed-devotions.xml | Devotions and stories |
| https://scripturelearning.org/feed-questions.xml | Published questions |
| https://scripturelearning.org/feed.json | The list the GitHub workflow reads |
| https://scripturelearning.org/card/questions/why-did-jesus-have-to-die.png | A picture with that question's title |

Questions have no photo of their own, so the site draws a title picture for each. The same happens for any devotion without a picture. This uses the `sharp` package. If `sharp` is missing, the general site picture (`/og-default.png`) is used instead.

---

## 7. Troubleshooting

**Start here:** run **Post to Social Media** with the test option **on**, then open the run and read **Post what is new**. A healthy result looks like this:

```
320 pages on the site. TEST RUN: nothing will be posted.
Bluesky: connected. 0 new.
Telegram: connected. 0 new.
```

| Message or symptom | Likely cause and fix |
|---|---|
| `Waiting for a runner to pick up this job` | GitHub is slow or having an incident. Check https://www.githubstatus.com and wait. Repeated cancelling doesn't help. |
| `feed.json answered 404` | The website files in section 5 aren't on the live site. Sync again. |
| `feed.json answered 403` | Cloudflare may be blocking GitHub. Check Cloudflare > Security > Events. |
| `feed.json answered 5xx` | The website or its server is down. |
| `The site's list is empty` or `did not send a proper list` | A website problem. Open `/feed.json` in a browser. Nothing is posted in this case. |
| `Bluesky answered 401` | Wrong handle or app password. Make a new app password and update the secret. Also check the `_atproto` record in Cloudflare. |
| `Telegram answered 401` or `404` | Wrong or revoked bot token. |
| `chat not found` | `TELEGRAM_CHANNEL` is wrong. This happened during setup, and saving `scripture_learning` again fixed it. |
| `fetch failed` or `the connection failed` | A network hiccup between GitHub and the service. The script retries by itself (since January 1, 2027). If it still fails, run it again with the test option off: only what is missing gets posted. |
| Telegram answers `403`, or mentions rights or administrators | The bot is no longer an administrator, or **Post Messages** is off. |
| `not set up yet (its two secrets are missing)` | One or both of that service's secrets are missing or misspelled. |
| `GitHub answered 403` | The workflow can't save its list. Check that `social-posts.yml` still has `contents: write`. |
| `Picture skipped` | The post still goes out, without a picture. Open the picture's address to see why. |
| `0 new`, but a page is missing | Check that it's live and in `/feed.json`. If it is, look for it in `posted.json`: it may be marked as done already. |
| The 3-hour check has stopped | GitHub turns off scheduled workflows in public repositories after 60 days without activity. Turn it back on from the workflow's page under Actions. |

### Pinterest
- Pins are made **oldest first, up to 200 a day**, within about 24 hours.
- Feed errors show under **Settings > Import content > RSS > Connect**.
- Don't remove and re-add a feed, and don't also connect `/feed.xml`. Either could create duplicate pins.
- If a board stays empty, check that the feed is set to that board and that the feed address opens.

---

## 8. Common changes

**Post a page again**
1. On GitHub, switch to the `social-state` branch and open `posted.json`.
2. Delete that page's line under `bluesky`, `telegram` or both. Watch the commas: the last line in each group has none.
3. Commit, then run the workflow with the test option off.

**Stop a page from being posted:** add a line for it under both services before the next run, for example `"/questions/some-question": "skip",`

**Pause Bluesky and Telegram:** Actions > Post to Social Media > the **...** menu > **Disable workflow**. Pages published in the meantime will be posted once it's turned back on.

**Pause Pinterest:** remove the feed in Pinterest's settings. Adding it back later may create duplicate pins.

**Change the hashtags:** edit the `TAGS` line near the top of `scripts/social-post.js`.

**Change how often it checks:** edit the `cron` line in `social-posts.yml`. Times there are in UTC.

**Remove all of this from the website:** delete the two added lines shown in section 5 and restart the site. Disable the GitHub workflow and remove the Pinterest feeds first.

---

## 9. Status at setup (December 30, 2026)

- Bluesky and Telegram: the first real post went out (Acts 23).
- Pages that were already on the site, other than Acts 23, were marked as done and not posted to Bluesky or Telegram.
- Pinterest: 145 devotions pinned within minutes. The 44 questions had not been pinned yet, most likely because of the daily limit.

## 10. If you ask someone for help

Give them:
1. This file.
2. The log from a **test** run of Post to Social Media.
3. A screenshot of the problem.

**Never send** the bot token, the app password, the website's `.env` file or the server's SSH key. Nobody needs them to diagnose a problem.

---

## 11. TikTok slides (made by hand, on the PC only)

TikTok is **not** automatic. The local site makes the slides, and they are uploaded by hand.

1. On the PC, open http://localhost:3000/tiktok and pick a question.
2. Check the words, press **Preview**, then **Save slides**.
3. Upload the numbered pictures to TikTok as a photo post, in order.
4. Copy the **Title** (90 characters at most) and **Description** (4,000 at most) into the matching boxes on TikTok.

- Slides are saved in `D:\Node Site\scripture-archive\tiktok-slides`, outside the website folder, so they are not synced.
- The code is `tools/tiktok.js`, loaded by `tools/feeds.js`. On the live site these pages answer "not found".
- Main points come from the question's "Key lessons" section. Verses come from the site's own Bible text.
- **Suggest catchy titles** is optional and uses the OpenAI key in `.env`. Everything else is free.
- The last slide always points to scripturelearning.org.
- Why not automatic: TikTok only lets approved apps post publicly, and does not accept in-house tools that upload to your own account.
