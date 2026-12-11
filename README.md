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

Open http://localhost:3000 and sign in with an operator account. Choose **Start Simulation** to play the seeded exercise. The final incident prompts a Protocol Zero decision. When the countdown expires, dispatch stays on hold until an operator decides. Choose **View Report** after the exercise, then use the report's PDF export. **Reset Demo** clears the shared simulation.

### Configure the demo

| Environment variable | Value |
| --- | --- |
| `GEMINI_API_KEY` | Server-only Gemini API key from Google AI Studio. Search Grounding requires an eligible billed project. |
| `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` | Browser key restricted to the Maps JavaScript API and the demo origins. |
| `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID` | JavaScript map ID from Google Cloud. |
| `NEXT_PUBLIC_SUPABASE_URL` | Demo project URL. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Supabase publishable key for sign-in, authenticated reads, and Realtime. |
| `SUPABASE_SECRET_KEY` | Server-only Supabase secret key for writes and reset. |

Apply [the MVP migration](supabase/migrations/001_mvp_init.sql) and then [the Gemini logging migration](supabase/migrations/002_gemini_model_logs.sql). Reapply the MVP migration on existing demo projects to restrict table reads to authenticated users.

In Supabase Authentication, disable **Allow new users to sign up**. Command creates confirmed email/password operator accounts in the Supabase Users dashboard. Use a dedicated demo database and synthetic data. Drive the exercise from one command dashboard and sign in on each responder device.

Without a Gemini key the app uses manual triage and an offline report for the seeded exercise. The Tactical Sector Board keeps locations and approvals available if the embedded Google Map is unavailable. **Retry Embedded Map** checks the interactive map again. If Google cached an authorization failure during a live exercise, retry opens a fresh map session in a new tab.

## AI and map setup

`gemini-3.5-flash-lite` leads all roles, followed by `gemini-3.1-flash-lite`, `gemini-3.8-flash`, and `gemini-4-hydrogen`. The client records the model that answered. Triage, surveillance, and logistics try Google Search Grounding until a grounded request hits a quota error for that run. Unverified reports keep their life-safety priority.

A model that returns HTTP 429 is skipped for 25 seconds. HTTP 503 gets one short retry with jitter. Individual attempts allow up to 9 seconds for text and 22 seconds for audio or video, within an overall incident budget. The simulation waits 1.5 seconds between incidents. If the model chain is unavailable, the feed shows a rate-limited fallback with the reported location, an unverified status, and any required Protocol Zero approval. Supabase agent logs retain the provider error codes.

The map uses the Maps JavaScript API and coordinates from the exercise or Gemini. The responder opens directions or a pin in Google Maps. The command dashboard retains the browser's hold-to-talk voice control.

## Render

Create a Blueprint from the repository using [render.yaml](render.yaml). Enter the six values at setup, including the browser settings required during build. The free Node Web Service builds with `npm ci --include=dev && npm run build`, starts with `npm start`, and serves `GET /api/health`. Add the assigned Render hostname to the Maps browser key's referrers.

### Live SOS, voice commands, and field data

- After submitting, the **Live Rescue Tracker** follows the report through operator review, dispatch, and responder acceptance. Tracker access stays in the submitting browser tab. The tracker lists nearby facilities from Google Maps or opens a Maps search.
- **15-Min Cascade Forecast** is a planning estimate based on the report and current conditions. Field Conditions uses Google first and falls back to Open-Meteo for missing weather or air quality.
- **Live SOS QR** opens the public `/sos` link. Intake accepts a message, a short voice recording, or an attachment up to 6 MB. Critical reports wait for operator approval. The page does not contact emergency services.
- **Hold to Speak Command** records up to 15 seconds in WebM or MP4. The adjacent text button offers typing and browser speech-to-text. Try “Status brief,” “Focus Georgetown,” or “Dispatch ground to Georgetown.” An approved dispatch uses the existing Supabase dispatch flow.
- Enable the **Weather API** and **Air Quality API** on a Google Maps Platform project to show field telemetry. Optionally set the server-only `GOOGLE_MAPS_API_KEY` with both API scopes. Otherwise the server tries the configured browser Maps key, which may be restricted from server requests. Live telemetry uses a ten-minute in-process cache.
- Nearby facilities come from Gemini's Google Maps grounding citations and must be checked for suitability. Google account restrictions and quota can make Maps grounding or field telemetry unavailable without blocking intake or dispatch.
