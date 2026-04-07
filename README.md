# VISITE TAGHAZOUT — Supabase + Vercel Setup

## Step 1 — Supabase

1. Go to https://supabase.com → New project
2. Note your **Project URL** and **anon public key** (Settings → API)
3. Go to **SQL Editor** → paste and run `SUPABASE_SETUP.sql`
4. Go to **Authentication → Users → Add user** → enter your admin email + password

## Step 2 — Configure the app

Open `src/supabase.js` and replace:
```
const SUPABASE_URL  = 'https://YOUR_PROJECT_ID.supabase.co'
const SUPABASE_ANON = 'YOUR_ANON_PUBLIC_KEY'
```
With your real values from Supabase Dashboard → Settings → API.

## Step 3 — Deploy to Vercel

1. Go to https://vercel.com → New Project
2. Upload this folder (or connect GitHub)
3. Framework: Vite  |  Build: npm run build  |  Output: dist
4. Click Deploy

## Local development

npm install
npm run dev
