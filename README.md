# Trace — Lost & Found Detective

A working lost-and-found MVP for local communities. File a lost or found report, add an image, browse nearby cases, review ranked leads, and submit private ownership evidence for human review.

## Run locally

```bash
npm install
npm run dev
```

Build and test:

```bash
npm test
npm run build
```

## What works in the MVP

- **Lost and found reporting** with item name, category, date, description, and location.
- **Image upload** with in-browser resizing to a lightweight JPEG before the image is saved.
- **Intelligent matching** ranks opposite-side reports using item/category terms, synonym normalization, private text descriptors, neighborhood, and date. The score is a lead—not proof of ownership.
- **Private claim flow** collects an ownership clue separately from public item details. Strong clue overlap is marked as promising, never as an automatic approval.
- **Five-agent workflow** (intake, visual cues, context, matching, ownership) runs deterministically in the browser and explains each check. No external AI service is required.
- **Reports, claim history, search, filters, and demo listings** persist in browser storage so the app works without credentials or a backend.

## Data and Supabase migration

The UI depends on the small `LostFoundRepository` boundary in `src/lib/repository.ts`. The current adapter is `BrowserRepository` (`localStorage`) so the hackathon MVP runs immediately without Supabase. The SQL starter in `supabase/schema.sql` separates public listings from private ownership details and claim evidence, and includes row-level security and photo-storage policies.

This demo intentionally does **not** pretend that browser-local data is shared or production-secure. Before public production use, connect Supabase Auth, implement the repository against the schema, move photos into the configured Storage bucket, and test the RLS policies with separate claimant and owner accounts. `localStorage` is suitable only for a same-browser demo.

## Vercel

This is a static Vite app and can be deployed with the Vercel Vite preset (build command `npm run build`, output directory `dist`). No environment variables are needed for the demo.
