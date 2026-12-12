# Ramble

Talk messy, get it sorted. Record a ramble; get a transcript, up to three summary lines and to-dos,
each linked to the second you said it. The plan and the reasoning behind it are in [SPEC.md](SPEC.md).

## How it fits together

```
Phone (Expo)                                   Supabase
  record → SQLite (source of truth)
  upload m4a ────────────────────────────────▶ audio-temp/{user}/{note}.m4a  (private, temporary)
  POST /process ─────────────────────────────▶ Edge Function: Deepgram → Claude → receipts check
  poll jobs row ◀──────────────────────────── jobs (result kept 7 days, audio deleted at once)
  save segments, summary, to-dos to SQLite
```

- `src/hooks/use-ramble-recorder.ts`: recording, waveform, pause, interruptions, 20-minute cap
- `src/lib/queue.ts`: the offline queue (upload, start job, poll, save; retries with backoff)
- `supabase/functions/process/`: the server pipeline
- `supabase/functions/_shared/receipts.ts`: drops any to-do whose quote isn't in the transcript
- `eval/`: 25 labelled rambles and the scoring script

## Run the app

```bash
npm install
npx expo run:ios       # or: npx expo run:android  (needs Android Studio or a phone)
```

Without a server the app still records and plays notes; they wait in the queue until the server is set up.

## Set up the server

You need accounts at [Supabase](https://supabase.com), [Deepgram](https://deepgram.com) and the
[Claude Console](https://platform.claude.com).

1. Create a Supabase project. In the Authentication settings, turn on **anonymous sign-ins**.
2. Link and push the database (jobs table, private audio bucket, policies, nightly clean-up):
   ```bash
   supabase login
   supabase link --project-ref <your-project-ref>
   supabase db push
   ```
3. Add the server secrets and deploy the function:
   ```bash
   cp supabase/functions/.env.example supabase/functions/.env   # then fill it in
   supabase secrets set --env-file supabase/functions/.env
   supabase functions deploy process
   ```
4. Point the app at the project: `cp .env.example .env.local`, fill in the URL and publishable key, restart `npx expo start`.

## Tests and checks

```bash
npm test             # recording rules, queue rules, receipts, dates, request validation
npm run typecheck    # app and server code
npx expo lint
```

## Eval

`eval/rambles.json` has 25 rambles with hand-labelled to-dos (today is fixed at Fri 11 Dec 2026).

```bash
ant auth login       # or export ANTHROPIC_API_KEY=...
npm run eval                       # Claude Sonnet 5.5
npm run eval -- claude-haiku-5-5   # compare
```

It prints precision, recall, due-date accuracy, how many to-dos the receipts check dropped, and the
cost, and saves the full output to `eval/results/`. Each run costs a few cents.
