# GUARDIAN ONE agent notes

- Use the shared stable fallback chain in `src/lib/constants.ts` for every agent. Record the model that answered.
- Use the shared `GoogleGenAI` client and the existing streamed analysis helpers. Send supported bundled media directly to Gemini.
- Use Google Search Grounding in the existing triage, surveillance, and logistics calls. Preserve life-safety priority when corroboration is missing and record `UNVERIFIED`.
- The app streams agent progress and decision summaries. The report uses the `G1-SITREP` prefix.
- Keep exercise inputs in `src/seed/seed_data.json`, shared demo data in the three Supabase tables, and Google Maps coordinates or handoff links in the existing views.
