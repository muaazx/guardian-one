---
name: scaffold-agent
description: Scaffold a GUARDIAN ONE demo agent using the existing Gemini client and response conventions.
---

# Scaffold a GUARDIAN ONE agent

1. Define the agent role and expected response in `src/lib/types.ts`.
2. Use the shared `GoogleGenAI` client in `src/lib/gemini-client.ts`. Select the appropriate model from `src/lib/constants.ts`.
3. Reuse the existing structured response and streaming helpers. Surface actionable summaries in the dashboard.
4. Use Google Search Grounding where the role needs public context. Keep verification independent of life-safety urgency.
