# GUARDIAN ONE

Autonomous Multi-Agent Crisis Command. Built for the Golden Hour.

GUARDIAN ONE is a hackathon simulation for triaging distress signals and coordinating civilian response. The command dashboard shows the incoming queue, map, agent activity, Protocol Zero approvals, and a printable mission report. Open `/responder` on a second device to follow Air, Marine, or Ground assignments and acknowledge or request backup.

## Run locally

Use Node.js 24.

```powershell
git clone https://github.com/muaazx/guardian-one.git
cd guardian-one
Copy-Item .env.example .env.local
npm ci
npm run dev
```

Open http://localhost:3000. Choose **Initialize** to play the seeded exercise. The final incident prompts a Protocol Zero decision. Choose **Generate Mission Report** after the exercise, then use the report's PDF export. **Reset Demo** clears the shared simulation.

### Configure the demo

| Environment variable | Value |
| --- | --- |
| `GEMINI_API_KEY` | Server-only Gemini API key from Google AI Studio. Search Grounding requires an eligible billed project. |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Browser key restricted to the Maps JavaScript API and the demo origins. |
| `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID` | JavaScript map ID from Google Cloud. |
| `NEXT_PUBLIC_SUPABASE_URL` | Demo project URL. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key for reads and Realtime. |
| `SUPABASE_SECRET_KEY` | Server-only Supabase secret key for writes and reset. |

Apply [the MVP migration](supabase/migrations/001_mvp_init.sql) and then [the Gemini logging migration](supabase/migrations/002_gemini_model_logs.sql) before running the shared demo. Use a dedicated demo database and synthetic data. The UI and shared write/reset endpoints are open to visitors. Run the exercise from one command dashboard and use the responder view on other devices.

The app can run in local browser mode when the public Supabase settings are unset. Without a Gemini key it uses manual triage and an offline report for the seeded exercise. The tactical map displays a setup message until both Maps values are set.

## AI and map setup

`gemini-3.5-flash-lite` leads coordinator routing and `gemini-4-hydrogen` leads specialist work. The shared client falls back across stable Flash and Flash-Lite models under quota or service pressure, and records the model that answered. Triage, surveillance, and logistics try Google Search Grounding. If grounding is unavailable, the incident stays unverified and keeps its life-safety priority.

The map uses the Maps JavaScript API and coordinates from the exercise or Gemini. The responder opens directions or a pin in Google Maps. The command dashboard retains the browser's hold-to-talk voice control.

## Render

Create a Blueprint from the repository using [render.yaml](render.yaml). Enter the six values at setup, including the browser settings required during build. The free Node Web Service builds with `npm ci --include=dev && npm run build`, starts with `npm start`, and serves `GET /api/health`. Add the assigned Render hostname to the Maps browser key's referrers.
