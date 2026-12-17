# Ramble: refined spec (v2)

> **Talk messy, get it sorted.** You talk for a couple of minutes. You get back a clean transcript, up to three summary lines, and to-dos you can check off. Every line links to the exact moment you said it.

This is a reviewed and tightened version of the original spec. **Part A** goes through each decision and says whether it stays, changes, moves later or gets cut. **Part B** is the spec to build from. **Part C** lists the questions only you can answer.

---

## Part A: Decision review

### The big three changes

**1. The phone owns the data. The server only processes it.**
The original has a full copy of every note, segment and to-do in Postgres, plus SQLite on the phone. That's two sources of truth, which means a sync engine: what happens when you check off a to-do offline, or edit on a second phone? Sync is the hardest problem in the whole spec, and the spec never mentions it.

Make the phone the source of truth. The server is a stateless "process this note" pipeline. It takes in audio, returns a result, and forgets it after a few days. That removes:
- the sync problem
- TanStack Query (there's no server state to cache)
- Supabase Realtime (the app polls a single job row)
- row-level security on six tables (one `jobs` table remains)
- most of the privacy surface (audio and notes aren't stored on your server)

The cost: no cross-device sync in v1, and reinstalling the app loses notes unless they were exported. That's fine for a portfolio v1. Sign-in and backup can come in Phase 2.

**2. The model cites transcript segments, not timestamps.**
The original asks the LLM for `source_start_ms: 41200`. LLMs are bad at copying long numbers and will sometimes make them up, which is the exact failure the receipts feature exists to catch.

Instead, number the transcript segments in the prompt (`[12] 01:23 I really need to send Priya the new deck…`) and have the model return `segment_ids: [12]` plus the quote. The server works out the timestamp from your own segment data, using word-level timing to find where the quote starts. The model never handles a timestamp, and the receipts check gets simpler: the quote only has to match text inside the segments it cited.

**3. Use structured outputs instead of a forced tool call.**
The original says to force output through a single tool. Claude Sonnet 5.5 rejects forced `tool_choice` (`any` or `tool`) with a 400 error. Use structured outputs (`output_config.format` with a JSON schema) instead. The API then guarantees the response matches the schema's shape. Keep Zod on the server for the rules a schema can't express: title length, valid dates, quotes that actually appear in the cited segments.

### Everything else

| # | Original decision | Verdict | Why |
|---|---|---|---|
| **Product** | | | |
| 1 | Audience: people who think out loud; not meetings | **Keep** | Clear and narrow. Leaving out multiple speakers is the right call. |
| 2 | Core loop: record → stop → watch it sort → check off | **Keep** | This is the right hero moment. |
| 3 | "Transcript streams in" on the processing screen | **Change** | Batch transcription returns everything at once, so nothing is really streaming. Animate the reveal on the phone once the result arrives: the transcript fades in, the summary types out, and the to-dos drop in. It looks the same and needs no streaming setup. Live transcription while you talk is a Phase 3 option. |
| 4 | Separate Processing screen | **Merge into Note screen** | The note screen shows its own processing state and then reveals the content in place. That's one less screen, and you end up where you'll read. |
| 5 | Separate Library screen | **Merge into Home** | Home is the record button plus the feed of notes and a search box. Two tabs total: Home and Inbox. |
| 6 | Principle: "Capture never fails" | **Keep, and test it** | See #13. An AAC/M4A file may be unreadable if the app is killed before the recording is finished. Check this in week 1 instead of assuming it works. |
| 7 | Principle: "Zero setup" | **Keep, and apply it to sign-in** | Use Supabase anonymous sign-in, so there's no account screen. Rate limits still work per anonymous user. |
| 8 | Accessibility not mentioned | **Add** | The record button gets a VoiceOver/TalkBack label and state, text respects Dynamic Type, and the reveal animation respects Reduce Motion. |
| **Capture** | | | |
| 9 | Hold-or-tap record button | **Change to tap only** | Holding a button for two minutes is tiring, and supporting both doubles the gesture logic and the tests. Tap to start, tap to stop. |
| 10 | Live waveform, timer, pause/resume | **Keep** | |
| 11 | 20-minute cap | **Keep** | At 64 kbps, 20 minutes is about 10 MB. That's a normal upload, and transcription and the LLM handle it in one pass. |
| 12 | Background recording | **Keep** | Expo's audio library supports it, and Android shows the required notification. Test locking the screen on a real phone in week 1. |
| 13 | Record in 5-minute chunks, stitch on server | **Move later; decide with week-1 test** | At 20 minutes there's no size reason to chunk. The only reason is crash safety. Restarting the recorder every 5 minutes can drop words at each boundary, and stitching adds server work. In week 1, kill the app mid-recording on both platforms and see whether the file survives. Only chunk if it doesn't. |
| 14 | Resumable uploads | **Cut** | A 1–10 MB file with retry-on-failure is enough. Resumable uploads only matter for much larger files. |
| 15 | Save to document directory, discard < 1 s | **Keep** | |
| **Processing** | | | |
| 16 | Deepgram Nova-3 or AssemblyAI | **Pick Deepgram** | It gives word timestamps, a filler-word option and fast transcription of recorded files. Keep the call in one function so you could switch later. Don't build for both. |
| 17 | Sonnet 5.5 for summary/to-dos, Haiku 5.5 for titles/tags | **Change to one model, one call** | Your own schema already has the title and tags coming out of the main call, so the Haiku call has nothing left to do. Use one call. Whether that model is Sonnet 5.5 or Haiku 5.5 should be decided by your eval (#27), not up front. Set Sonnet's effort low for this simple extraction. |
| 18 | ~1¢ per note | **Change to "≤3¢, measured"** | At your quoted $0.15–$0.45 per audio hour, transcribing 2 minutes alone costs 0.5–1.5¢. On top of that, Sonnet 5.5 ($2/$10 per million tokens) adds roughly 1–2¢. Haiku 5.5 ($0.10/$0.50) adds about 0.1¢. So 1¢ is only possible with Haiku. Log the real cost of each note and put it in the README. |
| 19 | < 10 s from stop to summary | **Keep as the target** | Uploading ~1 MB, transcribing and extracting should fit comfortably at low effort. Measure it in week 2. |
| 20 | Priority on each to-do | **Cut** | People rarely say a priority out loud, so the model would be guessing. Nothing in the Inbox sorts by it either. |
| 21 | 1–3 auto tags | **Move to Phase 2** | Tags add two tables and filter UI. Search covers finding old notes in v1. |
| 22 | Due dates from "by Friday" | **Keep, harden** | Send today's date and the user's time zone. The model returns both the resolved date and the original phrase ("by Friday"). The server rejects dates that aren't real or are more than a year out. The app shows the phrase next to the date so a wrong guess is obvious. |
| 23 | "Only extract a to-do if the speaker commits; empty list rather than guess" | **Keep** | This is the most important line in the prompt. |
| 24 | Handle refusals | **Add** | Check the response's stop reason before reading it. A refused note shows a "couldn't summarise" state with the transcript still available, instead of crashing the job. |
| **Trust / receipts** | | | |
| 25 | Quote + fuzzy match, drop failures | **Keep, improve with #2** | The match only has to search the cited segments (plus one neighbour on each side), so it's fast and rarely matches the wrong place. Summary lines are paraphrases, so they cite segments but skip the quote match. |
| 26 | Log dropped to-dos | **Add** | Count how often to-dos get dropped. A rising count means the prompt got worse. Put this number in the README too. |
| 27 | 25 hand-labelled rambles, precision/recall | **Keep, move to week 2** | This is the strongest engineering signal in the project. It needs text transcripts only, no audio, so it can run as a script on your laptop before the app can even show a note. |
| **Offline queue** | | | |
| 28 | States saved → uploading → transcribing → summarising → done | **Keep, add `failed`** | Each failure records a reason the user can read ("No speech heard", "Offline — will retry") and offers a retry button. |
| 29 | Retry with backoff | **Keep, add a request key** | The note's ID is created on the phone and sent with every retry. A retried request then never gets transcribed or charged twice. |
| 30 | Supabase Realtime to watch status | **Change to polling** | With one job per note, checking every 1–2 seconds while the app is open is simpler and gives the same experience. |
| 31 | Processing while the app is closed | **Out of scope, say so** | The queue runs while the app is open. A note recorded right before you lock the phone finishes processing the next time you open the app. Write this down as a known limit. |
| **Inbox & library** | | | |
| 32 | Today / Upcoming / Someday | **Keep, define the rules** | Today = due today, overdue, or snoozed until today. Upcoming = due later. Someday = no due date. |
| 33 | Swipe left to snooze | **Keep, add the field** | The original data model has no snooze field. Add `snoozed_until`; one swipe snoozes until tomorrow. |
| 34 | Full-text search | **Simplify** | A plain SQL text search is fast enough for hundreds of notes. Switch to SQLite's full-text search (FTS5) only if it gets slow. |
| **Delight** | | | |
| 35 | Haptics, settle animation | **Keep** | They're cheap and they make the app feel finished. |
| 36 | Home-screen widget | **Move to Phase 2** | It needs a native extension target. Also, a widget can't start the microphone itself; it can only open the app. |
| 37 | Shortcuts / Action Button | **Keep, via deep link** | `ramble://record` opens the app and starts recording. The Shortcuts app's "Open URL" action runs it from the Action Button or lock screen with no native code. This gives you the "1 tap" claim in v1. |
| 38 | Send to Reminders / Calendar | **Share sheet only in v1** | React Native's built-in Share covers it. Direct Calendar export is Phase 2. |
| 39 | Weekly digest, style re-runs | **Phase 3** | Agreed. |
| 40 | "Ask my rambles" with pgvector | **Phase 3, start without embeddings** | A year of daily 2-minute notes is roughly 150k tokens, which fits in one prompt with room to spare. Send all transcripts with segment numbers and cite them the same way as to-dos, with prompt caching to cut the cost. Add embeddings only once it stops fitting. This also keeps it working on the phone. |
| **Stack** | | | |
| 41 | Expo SDK 58 | **Change to "latest stable"** | Use whatever `create-expo-app` gives you on day one and pin it. Don't build against a version number written down in advance. |
| 42 | Expo Router, TypeScript, Reanimated, Gesture Handler | **Keep** | They come with the default template. |
| 43 | SQLite + Drizzle | **Keep** | You get typed queries, migrations and live queries that update the UI. |
| 44 | TanStack Query | **Cut** | See change #1: there's no server state to cache. |
| 45 | Supabase (Auth, Storage, Postgres, Edge Functions) | **Keep, smaller** | Anonymous sign-in, one temporary audio bucket, one `jobs` table, one function. |
| 46 | Sentry, EAS Build | **Keep** | |
| 47 | Maestro end-to-end tests | **Keep, narrower** | Recording from the microphone in a simulator is unreliable. Add a dev-only "use sample audio" option so Maestro can run the full flow. Unit-test the receipts matcher and the date checks separately. |
| **Privacy** | | | |
| 48 | Row-level security, signed URLs, delete everything, delete audio after transcription | **Keep, simpler** | Deleting server audio after transcription becomes the default, not a setting, because the phone keeps its own copy. "Delete everything" wipes the phone's database and recordings plus any server jobs. The privacy page names Deepgram and Anthropic as processors. |
| **Naming** | | | |
| 49 | "Ramble" | **Taken; pick another before release** | Checked 2026-12-17: the App Store already has "Ramble: Voice Notes", "Ramble: Talk to Text Notes" and "Ramble: Voice Notes for Watch". The name can stay in the repo until then. |

---

## Part B: Refined spec

### 1. Product

**For:** people who think out loud (students, founders, engineers) and anyone who does an end-of-day brain dump.
**Not for:** meetings, multiple speakers, or sharing notes with others.

**Core loop:** tap → ramble → tap → watch it sort itself → check things off.

**Principles**
1. **Capture never fails.** Audio is saved on the phone before anything touches the network, and a crash mid-recording is tested, not assumed.
2. **Every AI claim has a receipt.** Every summary line and to-do points to the segments it came from. A to-do whose quote isn't there is dropped.
3. **Your words, tidied.** Summaries stay first person, in the speaker's voice.
4. **Zero setup.** No account, folders or tags.
5. **Your notes stay on your phone.** The server processes a note and then forgets it.

**Targets**

| Metric | Target |
|---|---|
| Taps to start recording | 1 (in the app, or with the Action Button/Shortcut) |
| Stop → summary, 2-minute note | < 10 s |
| Cost per 2-minute note | ≤ 3¢, measured and logged |
| To-do precision on the eval set | ≥ 0.9 (only real to-dos get extracted) |
| To-do recall on the eval set | ≥ 0.8 (most real to-dos are found) |

### 2. Screens

| Screen | Purpose | Key elements |
|---|---|---|
| **Home** (tab) | Capture and find notes | Big record button that floods the screen red while recording (timer, live waveform, pause, stop), search box, feed of notes drawn with the shape of their audio, each showing its stage while it processes |
| **Note** | Read and check | Processing state, then the reveal. Summary / To-dos / Transcript tabs, player pinned at the bottom: drag along the audio's shape to move, with a ring where each to-do was said. Delete and share in the header. Tapping a line plays from that moment, and the transcript highlights each word as it's spoken. |
| **Inbox** (tab) | Act on to-dos | Today / Upcoming / Someday. Swipe right to complete, swipe left to snooze until tomorrow. A chip shows which note each to-do came from. |
| **Settings** (gear on Home) | Trust and control | Delete everything, privacy page, the `ramble://record` link, version. Data export comes in Phase 2. |

### 3. Capture

- Tap to start and tap to stop. Pause and resume. A live waveform from audio levels, and an elapsed timer.
- Mono AAC at ~64 kbps, saved in the app's document folder (not the cache, which the OS can clear).
- Hard cap of 20 minutes. A warning appears at 19 minutes.
- Recordings under 1 second are discarded as accidental taps, with a message saying so.
- Recording continues with the screen locked. Android shows the required notification.
- Interruptions (a phone call, headphones unplugged, Bluetooth dropping): pause automatically, save what's recorded so far, and show a "Paused — tap to resume" state.
- Opening `ramble://record` launches the app and starts recording straight away.

**Crash test (2026-12-17):** writing audio with Apple's encoder and killing the writer at 100 s showed:

| Format | After a kill | Seeking to 140 s plays |
|---|---|---|
| `.m4a` | unreadable, everything lost | 140.00 s |
| `.aac` (raw stream) | readable | 120.43 s, because players guess its length |
| `.aac` repackaged as `.m4a` | readable, all 100 s kept | 140.00 s |

**Decision:** no chunks. Record raw `.aac`, then repackage it as `.m4a` when you tap stop (`src/lib/aac.ts`, about 5 ms for 3 minutes of audio). If the app died, the same step runs at the next launch. Killing the real app 26 s into a recording in the iOS simulator kept all 26 s. Still to do: the same on a physical iPhone and Android phone.

### 4. Pipeline

```
Phone                                     Server (Supabase)
─────                                     ─────────────────
stop → save note (status=recorded)
upload to signed URL ───────────────────▶ audio-temp/{user}/{note_id}.m4a
POST /process {note_id, tz, today} ─────▶ insert job (key = note_id; a repeat returns the existing job)
                                          run in background:
                                            Deepgram: word timestamps, filler words off, sentence segments
                                            delete audio from bucket
                                            build numbered transcript, call Claude (structured output)
                                            check with Zod, verify receipts, work out timestamps
                                            job.status=done, job.result=JSON, log cost
poll GET /jobs/{note_id} every 1.5 s ◀──
write segments, summary, to-dos to SQLite
status=done → reveal animation
                                          jobs deleted after 7 days
```

**Queue:** each note's state is one of `recorded` → `uploading` → `transcribing` → `extracting` → `done`, or `failed`. A failed note stores a reason the user can read. Automatic retries back off at 2 s, 10 s, 60 s and 5 min, then wait for the user to tap retry. Being offline doesn't use up retries. A job stuck for 10 minutes is marked failed by the database, so it gets retried. Network changes and the app returning to the foreground restart the queue. Every request carries the note's ID, so a retry never charges twice.

**Limits:** 60 minutes of audio per user in any rolling 24 hours, counted from the `jobs` table (rolling, so the server never needs the user's time zone; changed from "resets at midnight" during the build). Going over returns `daily_limit`; the app says so and retries later with backoff.

### 5. LLM contract

**Input:** the system prompt (rules, voice, today's date, time zone), then the transcript as numbered segments:

```
[0] 00:00 Okay so, this week is a mess.
[1] 00:04 I really need to send Priya the new deck before Friday.
[2] 00:09 And maybe I should look at the pricing page again, not sure.
```

**Output schema** (sent as `output_config.format`, then checked again with Zod):

```json
{
  "title": "string",
  "summary": [
    { "text": "string", "segment_ids": [1, 2] }
  ],
  "todos": [
    {
      "text": "Send Priya the revised deck",
      "due_date": "2026-12-18",
      "due_phrase": "before Friday",
      "evidence_quote": "I really need to send Priya the new deck",
      "segment_ids": [1]
    }
  ]
}
```

`due_date` and `due_phrase` may each be `null`.

**Rules in the prompt**
- The title is at most 6 words. The summary has 1–3 lines, in the speaker's voice and first person.
- Only extract a to-do when the speaker commits to doing something. "Maybe I should…" is not a to-do. An empty list is a correct answer.
- `evidence_quote` is copied word for word from the cited segments.

**Server checks (Zod + code)**
- Title ≤ 6 words (trim it if longer). 1–3 summary lines. Every segment ID exists.
- Receipt check: normalise case, punctuation and filler words, then fuzzy-match the quote against the cited segments plus one neighbour on each side. If the match is below the threshold, drop the to-do and count it.
- A to-do's timestamp is the start of the first matched word. A summary line's timestamp is the start of its first cited segment.
- `due_date` must be a real date between today and one year from now; otherwise set it to `null` and keep the phrase.
- If the stop reason is a refusal, mark the job `done` with only the transcript and a note that summarising failed.
- If the schema check fails, retry once, then mark the job `failed`.

**Model:** one call per note. Start with **Claude Sonnet 5.5 at low effort**, run the eval, then run the same eval on **Claude Haiku 5.5**. If Haiku meets the precision/recall targets, use it, because it brings the cost per note under 1¢. Write the comparison up in the README.

### 6. Data model

**On the phone (SQLite + Drizzle): the source of truth**

| Table | Fields |
|---|---|
| `notes` | `id` (uuid, created on the phone), `created_at`, `duration_ms`, `audio_path`, `status`, `error`, `attempts`, `title` |
| `segments` | `note_id`, `idx`, `start_ms`, `end_ms`, `text`, `words` (JSON: `[{w, s, e}]` for highlighting) |
| `summary_points` | `note_id`, `idx`, `text`, `start_ms` |
| `todos` | `id`, `note_id`, `text`, `due_date`, `due_phrase`, `evidence_quote`, `start_ms`, `done_at`, `snoozed_until` |

**On the server (Postgres): temporary**

| Table | Fields |
|---|---|
| `jobs` | `note_id` (primary key), `user_id`, `status`, `error`, `result` (JSON), `audio_seconds`, `input_tokens`, `output_tokens`, `cost_usd`, `dropped_todos`, `created_at` |

Row-level security: users can read only their own jobs. A scheduled clean-up deletes jobs older than 7 days. The audio bucket is private, and files are deleted right after transcription, or when a job fails (a retry uploads again). Deepgram is told not to keep the audio for training (`mip_opt_out`). "Delete everything" calls the `forget` function, which removes the user's uploads, jobs and anonymous account.

### 7. Stack

| Layer | Choice |
|---|---|
| App | Expo (latest stable, pinned) + TypeScript + Expo Router |
| Audio | `expo-audio`, `expo-file-system` |
| Local data | `expo-sqlite` + Drizzle |
| UI | Reanimated, Gesture Handler, `expo-haptics` |
| Backend | Supabase: anonymous sign-in, Storage (temporary), one `jobs` table, Edge Functions |
| Speech-to-text | Deepgram Nova-3 |
| LLM | Claude Sonnet 5.5 or Haiku 5.5, picked by the eval; structured outputs. Gemini's free tier for testing and demos (2026-12-17) |
| Quality | Sentry, EAS Build, Maestro with a sample-audio option, unit tests for receipts and dates, eval script |

### 8. Six-week plan

| Week | Goal | Done when |
|---|---|---|
| 1 | Record + play on the phone | Waveform, pause/resume, interruptions handled, notes saved in SQLite, playback works. **The mid-recording crash test is done and the chunking decision made.** |
| 2 | Pipeline + eval | Anonymous sign-in, upload, `/process` (Deepgram + Claude), polling, transcript on screen. **25-ramble eval script runs on the laptop, with Sonnet and Haiku scores compared.** |
| 3 | The note screen | Summary/To-dos/Transcript tabs, tap-to-seek, word highlighting, receipts check with unit tests |
| 4 | Inbox + queue | Today/Upcoming/Someday, swipe actions, retries with backoff, airplane-mode test passes, daily limits |
| 5 | Polish | Reveal animation, haptics, `ramble://record` + Shortcut, empty and error states, delete everything, accessibility pass |
| 6 | Ship | TestFlight + Play internal builds, Sentry, README with diagram, eval scores, cost and latency per note, 45-second demo video |

**Phase 2:** widget, tags, data export, Calendar/Reminders export, sign-in with backup and sync, recording in chunks if week 1 didn't need it.
**Phase 3:** "Ask my rambles" (all transcripts in one prompt first), weekly digest, style re-runs, live transcription while recording.

### 9. Interview stories this gives you

1. **Receipts:** the model cites segments, never timestamps; quotes are fuzzy-matched; drop rates are tracked.
2. **The eval:** precision and recall on 25 labelled rambles, and how a model choice was made from numbers.
3. **Offline queue:** saving before uploading, request keys so retries never charge twice, retries with backoff.
4. **Crash-safe capture:** what happens to a half-written audio file, tested on two platforms.
5. **Cost:** cost per note logged and charted, and how switching models moved it.
6. **Local-first:** why the server forgets everything, and what that bought for privacy and simplicity.

### 10. Out of scope for v1

Telling speakers apart, meeting bots, transcribing on the phone, sharing and collaboration, a web app, syncing across devices.

---

## Part C: Questions for you

1. ~~**Phone-first data (change #1):** are you OK with no cross-device sync and no backup in v1?~~ **Decided (2026-12-11): yes, phone-first.** Sign-in, backup and sync stay in Phase 2.
2. ~~**Platforms:** iOS first, Android first, or both from week 1?~~ **Decided (2026-12-11): both from week 1.** TestFlight needs an Apple Developer account ($99/year).
3. **Accounts you'll need to create:** Supabase, Deepgram and the Anthropic Console. All three have free credit or a free tier to start.
