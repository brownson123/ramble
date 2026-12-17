# Ramble

Talk messy, get it sorted. Record a ramble; get a transcript, up to three summary lines and to-dos,
each linked to the second you said it. The plan and the reasoning behind it are in [SPEC.md](SPEC.md).

## How it fits together

```mermaid
flowchart LR
  subgraph Phone["Phone (Expo)"]
    rec[Record .aac] --> fix[Repackage as .m4a] --> db[(SQLite<br/>source of truth)]
    db --> queue[Offline queue]
  end
  subgraph Server["Supabase (temporary)"]
    bucket[(audio-temp)]
    fn[process function]
    jobs[(jobs, kept 7 days)]
  end
  queue -- upload --> bucket
  queue -- start job --> fn
  bucket --> fn
  fn --> dg[Deepgram<br/>word timings] --> llm[Gemini or Claude<br/>cites segments] --> receipts[Receipts check] --> jobs
  jobs -- poll --> queue
```

- `src/hooks/use-ramble-recorder.ts`: recording, waveform, pause, interruptions, 20-minute cap
- `src/lib/aac.ts`, `src/lib/recordings.ts`: crash-safe recordings, and the loudness shape drawn for each note
- `src/components/on-air.tsx`, `src/components/voiceprint.tsx`: the recording screen and that shape
- `src/lib/queue.ts`: the offline queue (upload, start job, poll, save; retries with backoff)
- `supabase/functions/process/`: the server pipeline. `forget/` is "Delete everything".
- `supabase/functions/_shared/receipts.ts`: drops any to-do whose quote isn't in the transcript
- `eval/`: 25 labelled rambles and the scoring script
- `e2e/`: a stand-in server, sample audio and a Maestro test

**Receipts.** The model never handles a timestamp. It gets numbered transcript segments, cites them by number and
quotes the words; the server checks the quote is really there and works out the time itself.

**Crash-safe recording.** An `.m4a` is unreadable if the app dies before it's finished. Raw `.aac` survives, but
players guess its length, so tap-to-play was 20 seconds off in a 3-minute file. Ramble records `.aac` and adds the
missing index afterwards, at stop or at the next launch. The measurements are in [SPEC.md](SPEC.md#3-capture).

## Run the app

```bash
npm install
npx expo run:ios       # or: npx expo run:android  (needs Android Studio or a phone)
```

Without a server the app still records and plays notes; they wait in the queue until the server is set up.

**Try everything with no accounts.** Run the stand-in server and the app in two terminals, then tap
**Use sample audio** on Home (development builds only):

```bash
npm run fake-server
```

```bash
npm run start:fake
```

## Set up the server

You need accounts at [Supabase](https://supabase.com), [Deepgram](https://deepgram.com), and either
[Google AI Studio](https://aistudio.google.com/api-keys) or the [Claude Console](https://platform.claude.com). Set a
monthly spending limit on anything paid: each install can process an hour of audio a day, and there's no overall cap.

`SUMMARY_MODEL` picks who writes the summary and to-dos. `gemini-3.1-flash-lite` is free to test with, but on the free tier
[Google may train on the transcripts and have people read them](https://ai.google.dev/gemini-api/docs/terms), and asks
you not to send personal information. Use it for made-up rambles only. Google retires this model on 7 May 2027;
`gemini-3.5-flash-lite` replaces it. Newer free models were too busy to use when tested (17 Dec 2026).

1. Create a Supabase project. In the Authentication settings, turn on **anonymous sign-ins**.
2. Link and push the database (jobs table, private audio bucket, policies, clean-up jobs):
   ```bash
   supabase login
   supabase link --project-ref <your-project-ref>
   supabase db push
   ```
3. Add the server secrets and deploy both functions:
   ```bash
   cp supabase/functions/.env.example supabase/functions/.env   # then fill it in
   supabase secrets set --env-file supabase/functions/.env
   supabase functions deploy
   ```
4. Point the app at the project: `cp .env.example .env.local`, fill in the URL and publishable key, restart `npx expo start`.

## Tests and checks

```bash
npm test             # recording, queue, receipts, dates, sharing, crash-report scrubbing
npm run typecheck    # app and server code
npx expo lint
```

**Look.** Red means sound is live: it fills the screen while recording and the player while playing, and is kept off
everything else except the record button. Colours and fonts are in `src/constants/theme.ts`.

**End-to-end test.** With the stand-in server and app running as above, and [Maestro](https://maestro.dev) installed:

```bash
maestro test e2e/ramble.yaml
```

The sample audio was made with the macOS `say` voice and is for development only.

## Eval

`eval/rambles.json` has 25 rambles with hand-labelled to-dos (today is fixed at Fri 11 Dec 2026).

```bash
ant auth login       # or export ANTHROPIC_API_KEY=...
npm run eval                       # Claude Sonnet 5.5
GEMINI_API_KEY=... npm run eval -- gemini-3.1-flash-lite
npm run eval -- claude-haiku-5-5   # compare
```

It prints precision, recall, due-date accuracy, how many to-dos the receipts check dropped, and the
cost, and saves the full output to `eval/results/`. Each Claude run costs a few cents.

| | Target | Gemini 3.1 Flash-Lite | Sonnet 5.5 | Haiku 5.5 |
|---|---|---|---|---|
| To-do precision | ≥ 0.9 | 1.0 | not run yet | not run yet |
| To-do recall | ≥ 0.8 | 1.0 | not run yet | not run yet |
| Cost per 2-minute note | ≤ 3¢ | free; 0.75¢ for 90 s at paid prices | not measured yet | not measured yet |
| Stop → summary, 2-minute note | < 10 s | 5 s for 90 s | not measured yet | not measured yet |

Cost per note is in the `jobs` table:

```sql
select model, count(*), avg(cost_usd), avg(extract(epoch from updated_at - created_at)) as seconds from jobs where status = 'done' group by model;
```

## Release

Builds run on [EAS](https://docs.expo.dev/build/introduction/) (`eas.json`). You need an Expo account, an Apple Developer
account ($99 a year) and a Google Play developer account ($25 once).

Before anyone else uses it: move `SUMMARY_MODEL` to a paid model (Claude, or Gemini with billing on) and update the two
sections about Gemini in `src/app/privacy.tsx`.

1. `npx eas-cli@latest init`, then add the variables from `.env.example` to the `production` environment on expo.dev.
2. ```bash
   npx eas-cli@latest build --profile production --platform all
   ```
3. ```bash
   npx eas-cli@latest submit --platform all   # TestFlight, and Play's internal track
   ```

**Crash reports** are off until `EXPO_PUBLIC_SENTRY_DSN` is set, and only run in release builds. For readable stack
traces, also set `SENTRY_ORG`, `SENTRY_PROJECT` and `SENTRY_AUTH_TOKEN`, and remove `SENTRY_DISABLE_AUTO_UPLOAD` from
`eas.json`. Reports leave out note content (`src/lib/crash-reports.ts`).

## Known limits

- Notes are processed only while the app is open. One recorded just before you lock the phone finishes next time.
- No sync or backup: deleting the app deletes the notes.
- Deleting one note removes it from the phone. Its server copy goes within 7 days, like every other note's.
- Notes recorded before the loudness shape was added show a flat line.
- "Delete everything" also resets the daily limit, because the next note uses a new anonymous account.
