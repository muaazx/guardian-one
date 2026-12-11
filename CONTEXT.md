# GUARDIAN ONE demo flow

Autonomous Multi-Agent Crisis Command. Built for the Golden Hour.

1. Sign in on the command dashboard and the responder view on another device.
2. Start the exercise. The first of 11 synthetic signals arrives at two seconds, with subsequent signals four seconds apart.
3. Review text and audio triage, video surveillance, the map, and the agent activity panel. Use Locate or Play Media on a processed card.
4. Review the final Protocol Zero rescue request. Authorize or decline it. After the countdown, the request stays on hold until an operator decides.
5. Switch the responder view to Marine and acknowledge the rescue assignment or request backup.
6. Generate the G1 SITREP and use the print-to-PDF control. Reset Demo clears the three shared tables.

Zustand controls the clock and active UI. Supabase shares incidents, agent logs, and dispatch records. Gemini Search Grounding supplies public context for the exercise, while the incident's reported hazards drive urgency. See [README.md](README.md) for local and Render setup.
