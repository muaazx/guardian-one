# GUARDIAN ONE

**Autonomous Multi-Agent Crisis Command. Built for the Golden Hour.**

[![Open Command Center](https://img.shields.io/badge/Open-Command_Center-10B981?style=for-the-badge&logo=render&logoColor=white)](https://guardian-one.onrender.com)
[![Try Public SOS](https://img.shields.io/badge/Try-Public_SOS-DC2626?style=for-the-badge)](https://guardian-one.onrender.com/sos)
[![Gemini API](https://img.shields.io/badge/Gemini_API-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white)](https://ai.google.dev/gemini-api)
[![Google Maps Platform](https://img.shields.io/badge/Google_Maps_Platform-34A853?style=for-the-badge&logo=googlemaps&logoColor=white)](https://mapsplatform.google.com/)
[![Google Weather API](https://img.shields.io/badge/Google_Weather_API-0284C7?style=for-the-badge&logo=googlemaps&logoColor=white)](https://developers.google.com/maps/documentation/weather/overview)
[![Google Air Quality API](https://img.shields.io/badge/Google_Air_Quality_API-0D9488?style=for-the-badge&logo=googlemaps&logoColor=white)](https://developers.google.com/maps/documentation/air-quality/overview)
[![Google AI Studio](https://img.shields.io/badge/Google_AI_Studio-1A73E8?style=for-the-badge&logo=google&logoColor=white)](https://aistudio.google.com/)
[![Google Cloud](https://img.shields.io/badge/Google_Cloud-4285F4?style=for-the-badge&logo=googlecloud&logoColor=white)](https://console.cloud.google.com/)
[![Google Stitch](https://img.shields.io/badge/Designed_with-Google_Stitch-8E5CFF?style=for-the-badge&logo=google&logoColor=white)](https://stitch.google.com/projects/7772660118243616914)
[![Google Fonts](https://img.shields.io/badge/Google_Fonts-EA4335?style=for-the-badge&logo=googlefonts&logoColor=white)](https://fonts.google.com/)

**What happens between someone asking for help and a responder getting the right assignment?**

GUARDIAN ONE is a hackathon prototype that connects a citizen’s SOS, an operator’s dispatch decision, and a field team’s response in one workflow. Gemini turns text, voice, photos, and video into a brief. Google Maps and field conditions add local context. A human operator makes the call on high-risk dispatches, and the citizen can follow their own report from their phone.

![Google Stitch design concepts for Guardian One, including the orbital launch, tactical Command Center, SOS QR, voice commands, and dispatch approval](docs/images/stitch-screen-detail.png)

*Google Stitch design prototypes for the orbital launch, Command Center, Live SOS QR, and Protocol Zero approval.*

## 🎮 What to watch in the demo

1. **Launch from orbit.** Sign in to Command Center and choose **Launch Live Simulation**. The map flies to the first located report while the mission strip shows what is happening, from incoming signal through audio or video review, the **15-Min Outlook**, and the response decision. Hide the controls with **Cinema Mode** to explore the map.
2. **Send an SOS from a phone.** Open **Live SOS QR** or visit [`/sos`](https://guardian-one.onrender.com/sos). Try a fictional report in Spanish or Urdu with a demo location. The phone can send text, a recording, a photo, or a short video. Command receives the report, and the citizen sees their own **Live Rescue Tracker**, with safety guidance and a shelter or hospital search link.
3. **Make the dispatch decision.** **Protocol Zero** holds a high-risk dispatch until an operator approves or declines it. The clock can run out while the decision stays on hold. Try **Status summary** or **Focus top urgent alert** using the voice or typed command controls.
4. **Close the loop.** Open **Field Responders** on a second signed-in device. Choose Air Rescue, Water Rescue, or Ground Team. The assigned team can open the location in Google Maps, accept the assignment, request backup, or close an SOS assignment. The citizen can see the dispatch and **En route** updates on their tracker.
5. **Review what happened.** Open **View Report** for the incident log, urgent alerts, dispatched teams, and recorded outlooks. The report has a print-friendly layout for saving to PDF.

The SOS form is public. Command Center and Field Responders require an invited operator account. Please use fictional reports during the demo and contact local emergency services directly for real emergencies.

## 🏗️ Architecture

```text
+-----------------------------------------------------------------------+
|                     OPERATOR, RESPONDER & CITIZEN                     |
|                                                                       |
|  [Command Center (/)]      [Field Responders]      [Live SOS (/sos)]  |
|   Orbital 3D Globe          Air / Water / Ground    Multilingual Form |
|   Floating Tactical HUD     Maps & Dispatch         Live Status Tracker |
+---------+---------------------------+------------------------+--------+
          |                           |                        |
          v                           v                        v
+-----------------------------------------------------------------------+
|                    NEXT.JS SERVER & AGENT PIPELINE                    |
|                                                                       |
|  [Route Handlers] ---> [Multi-Agent Pipeline]   [Field Conditions]    |
|   Stream · Override     Coordinator · Triage     Google Weather & AQI |
|   Dispatch · Voice      Surveillance · Logistics  + 15-Min Outlook    |
|   SOS · Report          Reporter                                      |
+----+-------------------------+--------------------------+------------+
     |                         |                          |
     v                         v                          v
+------------------------+  +------------------------+  +---------------+
| GOOGLE AI & MAPS       |  | PERSISTENCE & REALTIME |  | RESILIENCE    |
|                        |  |                        |  |               |
| Gemini API             |  | Supabase Postgres      |  | 2D Map /      |
| (Multimodal + Grounding|  | + Auth + Realtime      |  | Sector Board  |
|  Search & Maps)        |  |                        |  |               |
| Maps JS API (3D + 2D)  |  |                        |  | Open-Meteo    |
| Weather & Air Quality  |  |                        |  | Fallback      |
+------------------------+  +------------------------+  +---------------+
```

## 🔍 Where Google powers the experience

| Technology | What judges can see |
| --- | --- |
| **🎨 Google Stitch** | The design concepts behind the orbital launch, tactical HUD, mobile SOS flow, responder workspace, and human approval screen. [Open the Stitch project](https://stitch.google.com/projects/7772660118243616914) |
| **✨ Gemini API + Google Gen AI SDK** | The Coordinator routes reports, Triage assesses urgency, Surveillance reviews visual evidence, Logistics recommends teams, and the Reporter drafts the incident summary. Gemini also transcribes and translates SOS reports and understands spoken or typed operator commands. [Gemini API](https://ai.google.dev/gemini-api) |
| **🔎 Grounding with Google Search** | Adds public context and can help corroborate locations or incident details. Operators can see when a report still needs review, and urgent reports retain their urgency while the facts are checked. [Search grounding](https://ai.google.dev/gemini-api/docs/google-search) |
| **📍 Grounding with Google Maps** | Finds nearby facilities such as hospitals or shelters and attaches Google Maps source links when available. The SOS tracker can also open a Maps search near the reported location. [Maps grounding](https://ai.google.dev/gemini-api/docs/generate-content/maps-grounding) |
| **🌍 Maps JavaScript API + Photorealistic 3D Maps** | Powers the interactive Earth view, incident pins, camera fly-ins, site orbits, and the 2D map option. Responders can also open incident locations in Google Maps. [3D Maps](https://developers.google.com/maps/documentation/javascript/3d/overview) |
| **🌦️ Google Weather API** | Shows temperature, wind, gusts, and available precipitation or visibility data in **Field Conditions**. Gemini uses the available weather context in the **15-Min Outlook**. [Weather API](https://developers.google.com/maps/documentation/weather/overview) |
| **🌫️ Google Air Quality API** | Adds local air quality and available pollutant information to the incident brief. The **15-Min Outlook** gives operators a planning estimate based on the reported hazard and available conditions. [Air Quality API](https://developers.google.com/maps/documentation/air-quality/overview) |
| **🔑 Google AI Studio + Google Cloud Console** | Provide Gemini API access and configuration for the Maps Platform APIs, browser key restrictions, and the 2D map ID. [Google AI Studio](https://aistudio.google.com/) · [Google Cloud Console](https://console.cloud.google.com/) |
| **🔤 Google Fonts** | Inter and Plus Jakarta Sans give the tactical console, mobile tracker, and printable report a consistent type system. [Google Fonts](https://fonts.google.com/) |

## 🛟 How the demo stays usable

- **Map fallback.** The Command Center moves from the 3D globe to the 2D Google Map or the draggable **Tactical Sector Board** as needed. Incident selection, locations, and approval controls remain available.
- **AI fallback.** A shared Gemini model chain handles temporary service problems. When it runs out of options, the app keeps the original report and presents a quick safety estimate for operator review.
- **Field conditions fallback.** Google Weather and Air Quality are the first choice. Open-Meteo provides a secondary source for either feed when needed.

## 🖼️ Behind the screens

![The Guardian One Google Stitch project canvas with the orbital intro, SOS, responder, approval, and reporting concepts](docs/images/stitch-project-overview.png)

*The full Stitch project canvas, from the citizen’s first report to the operator’s printable summary.*

[View the Google Stitch project](https://stitch.google.com/projects/7772660118243616914) · [View the Google Antigravity development workspace](Google%20Technologies%20Evidence/Antigravity-Workspace-guardian-one.jpeg)

## 🧱 Tech stack

**Next.js, TypeScript, and Tailwind CSS** for the web app · **Gemini and Google Maps Platform** for analysis and mapping · **Supabase** for invite-only sign-in, PostgreSQL, and live updates · **Render** for hosting.

### Google technologies used

[![Gemini API](https://img.shields.io/badge/Gemini_API-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white)](https://ai.google.dev/gemini-api)
[![Google Search Grounding](https://img.shields.io/badge/Google_Search_Grounding-2563EB?style=for-the-badge&logo=google&logoColor=white)](https://ai.google.dev/gemini-api/docs/google-search)
[![Maps JavaScript API](https://img.shields.io/badge/Maps_JavaScript_API-34A853?style=for-the-badge&logo=googlemaps&logoColor=white)](https://developers.google.com/maps/documentation/javascript)
[![Photorealistic 3D Maps](https://img.shields.io/badge/Photorealistic_3D_Maps-16A34A?style=for-the-badge&logo=googlemaps&logoColor=white)](https://developers.google.com/maps/documentation/javascript/3d/overview)
[![Grounding with Google Maps](https://img.shields.io/badge/Grounding_with_Google_Maps-15803D?style=for-the-badge&logo=googlemaps&logoColor=white)](https://ai.google.dev/gemini-api/docs/generate-content/maps-grounding)
[![Google Weather API](https://img.shields.io/badge/Google_Weather_API-0284C7?style=for-the-badge&logo=googlemaps&logoColor=white)](https://developers.google.com/maps/documentation/weather/overview)
[![Google Air Quality API](https://img.shields.io/badge/Google_Air_Quality_API-0D9488?style=for-the-badge&logo=googlemaps&logoColor=white)](https://developers.google.com/maps/documentation/air-quality/overview)
[![Google AI Studio](https://img.shields.io/badge/Google_AI_Studio-1A73E8?style=for-the-badge&logo=google&logoColor=white)](https://aistudio.google.com/)
[![Google Cloud](https://img.shields.io/badge/Google_Cloud-4285F4?style=for-the-badge&logo=googlecloud&logoColor=white)](https://console.cloud.google.com/)
[![Google Stitch](https://img.shields.io/badge/Google_Stitch-8E5CFF?style=for-the-badge&logo=google&logoColor=white)](https://stitch.google.com/projects/7772660118243616914)
[![Google Fonts](https://img.shields.io/badge/Google_Fonts-EA4335?style=for-the-badge&logo=googlefonts&logoColor=white)](https://fonts.google.com/)
