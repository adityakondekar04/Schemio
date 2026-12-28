# Schemio — Voice-First AI Government Scheme Co-Pilot

[![Live Demo](https://img.shields.io/badge/Live%20Demo-schemio--kappa.vercel.app-38432b?style=for-the-badge&logo=vercel)](https://schemio-kappa.vercel.app)
[![Next.js 15](https://img.shields.io/badge/Next.js-15-000000?style=for-the-badge&logo=nextdotjs)](https://nextjs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white)](https://www.typescriptlang.org)
[![Prisma + Neon](https://img.shields.io/badge/Prisma-Neon%20Postgres-2D3748?style=for-the-badge&logo=prisma)](https://neon.tech)
[![Tests](https://img.shields.io/badge/Vitest-207%20Passing-4c7c3e?style=for-the-badge&logo=vitest&logoColor=white)](#scripts)

**Live Deployment:** [https://schemio-kappa.vercel.app](https://schemio-kappa.vercel.app)

> **Quick Tip for Testing:** Please try the **Sign Up** option ([`/signup`](https://schemio-kappa.vercel.app/signup)) with email and mobile number instead of Google OAuth when testing the live app.

> **Making government welfare schemes and scholarships as simple to access as having a phone conversation.**

---

## Problem Statement

Every year, millions of eligible Indian citizens—students, farmers, women, and persons with disabilities—miss out on government welfare schemes and scholarships. Not because they don't qualify, but because eligibility criteria are buried across fragmented portals, document prerequisites are unclear, and language barriers make navigating official forms intimidating.

## Solution

**Schemio** pairs a **voice-first multilingual AI Co-Pilot** (English, Hindi, and Marathi) with a **deterministic, citation-backed rule engine**. Instead of filling out repetitive forms or risking hallucinated AI advice, citizens simply talk naturally—just like a phone call—get verified eligibility backed by official rule clauses, prepare documents with a live synchronized checklist, and receive proactive SMS/WhatsApp alerts when new eligible schemes are published.

---

## Live Product Tour

| Route | Experience | Live Link |
| --- | --- | --- |
| **Landing** | Editorial overview & instant Co-Pilot prompt handoff | [schemio-kappa.vercel.app](https://schemio-kappa.vercel.app) |
| **Voice AI Co-Pilot** | Phone-call voice mode, inline scheme cards, live checklist & application guide | [schemio-kappa.vercel.app/copilot](https://schemio-kappa.vercel.app/copilot) |
| **Citizen Dashboard** | Custom minimalist SVG-illustrated cards, EN/HI/MR switcher & Admin Studio | [schemio-kappa.vercel.app/dashboard](https://schemio-kappa.vercel.app/dashboard) |
| **Scheme Detail** | Full criteria trace, Step-0 document DAG, apply steps & YouTube tutorial | [schemio-kappa.vercel.app/schemes/pm-kisan](https://schemio-kappa.vercel.app/schemes/pm-kisan) |
| **Proactive Alerts** | SMS & WhatsApp alert subscriptions + delivery receipts | [schemio-kappa.vercel.app/alerts](https://schemio-kappa.vercel.app/alerts) |
| **Rule QA Sandbox** | Deterministic persona evaluator with 100% clause citation verification | [schemio-kappa.vercel.app/evaluate](https://schemio-kappa.vercel.app/evaluate) |

---

## Product Walkthrough Videos

> **All Demo Videos (Google Drive):** [Open Schemio Demo Folder](https://drive.google.com/drive/folders/1OoD7Q-_Q9De5wL4OgpgisuIeZtrgInwp?usp=sharing) — click any video thumbnail below to watch in browser.

### 1. Launch & Product Overview

Watch in sequence — start with the **Launch Intro** (`launch.mp4`) followed immediately by the **Initial Product Explanation** (`Initial Product Explanation.mp4`):

<table>
  <tr>
    <td align="center" width="50%">
      <a href="https://drive.google.com/drive/folders/1OoD7Q-_Q9De5wL4OgpgisuIeZtrgInwp?usp=sharing" target="_blank">
        <img src="./public/thumbnails/01-launch.svg" alt="Watch Launch Intro Video" width="100%" />
      </a>
      <br />
      <strong>1. Launch Intro</strong> — <a href="https://drive.google.com/drive/folders/1OoD7Q-_Q9De5wL4OgpgisuIeZtrgInwp?usp=sharing">Watch on Drive</a> · <a href="./launch.mp4">Repo file</a>
    </td>
    <td align="center" width="50%">
      <a href="https://drive.google.com/drive/folders/1OoD7Q-_Q9De5wL4OgpgisuIeZtrgInwp?usp=sharing" target="_blank">
        <img src="./public/thumbnails/02-product-explanation.svg" alt="Watch Initial Product Explanation Video" width="100%" />
      </a>
      <br />
      <strong>2. Initial Product Explanation</strong> — <a href="https://drive.google.com/drive/folders/1OoD7Q-_Q9De5wL4OgpgisuIeZtrgInwp?usp=sharing">Watch on Drive</a> · <a href="./Initial%20Product%20Explanation.mp4">Repo file</a>
    </td>
  </tr>
</table>

---

### 2. AI Co-Pilot Assistance & Admin Studio

End-to-end demonstration of the conversational AI Co-Pilot, dynamic document checklist, document verification, and Admin Studio scholarship publishing:

<p align="center">
  <a href="https://drive.google.com/drive/folders/1OoD7Q-_Q9De5wL4OgpgisuIeZtrgInwp?usp=sharing" target="_blank">
    <img src="./public/thumbnails/03-copilot-admin.svg" alt="Watch AI Co-Pilot Assistance and Admin Studio Demo" width="760" />
  </a>
</p>
<p align="center">
  <a href="https://drive.google.com/drive/folders/1OoD7Q-_Q9De5wL4OgpgisuIeZtrgInwp?usp=sharing"><strong>▶ Watch <code>Copilot(AI Assistance) and Admin.mp4</code> on Google Drive</strong></a> · <a href="./Copilot(AI%20Assistance)%20and%20Admin.mp4">Repo file</a>
</p>

---

### 3. Marathi Voice-First Experience

Live demonstration of natural Marathi (`मराठी`) phone-call voice interaction with the Schemio Co-Pilot:

<p align="center">
  <a href="https://drive.google.com/drive/folders/1OoD7Q-_Q9De5wL4OgpgisuIeZtrgInwp?usp=sharing" target="_blank">
    <img src="./public/thumbnails/04-marathi-voice.svg" alt="Watch Marathi Voice-First Co-Pilot Demo" width="760" />
  </a>
</p>
<p align="center">
  <a href="https://drive.google.com/drive/folders/1OoD7Q-_Q9De5wL4OgpgisuIeZtrgInwp?usp=sharing"><strong>▶ Watch <code>marathi voice.mp4</code> on Google Drive</strong></a> · <a href="./marathi%20voice.mp4">Repo file</a>
</p>

---

### 4. Proactive WhatsApp Notification Alert

Example of an automated eligibility alert sent to a matched citizen when a new scheme or scholarship is published:

<p align="center">
  <img src="./7e7520ba-0597-4f12-b4e7-84453b574b63.jpg" alt="Schemio WhatsApp Eligibility Notification Screenshot" width="360" />
</p>

---

## System Architecture

```mermaid
flowchart LR
    U["Citizen (Voice / Text in EN, HI, MR)"] --> C["Voice-First Copilot UI<br/>(Phone-Call FSM + Inline Cards)"]
    C --> T["POST /api/chat/turn<br/>(Advisory-Locked Transaction)"]
    T --> NLU["Gemini / Qwen NLU<br/>+ Multilingual Document NLU"]
    NLU --> E["Deterministic Tri-State<br/>Rule Engine & Document DAG"]
    E --> DB[("Neon PostgreSQL<br/>(Prisma ORM + Persistent Memory)")]
    T --> V["POST /api/chat/document/verify<br/>(Consent + Magic-Byte Check)"]
    A["Admin Studio"] --> PUB["POST /api/admin/schemes/create"]
    PUB --> DB
    PUB --> M["matchAndNotify()<br/>Idempotent SMS & WhatsApp Alerts"]
```

---

## Key Features

### 1. Voice-First Conversational AI Co-Pilot (`/copilot`)
- **Unified Bottom-Dock Phone-Call Mode:** Start a live voice conversation directly from the composer's **Voice** button. Driven by a pure turn-taking finite-state machine (`src/lib/voice/call-fsm.ts`), real speech input (`SpeechRecognition` / Sarvam AI STT) with live RMS waveform metering, and real spoken AI replies (Sarvam AI TTS / `speechSynthesis` in `en-IN`, `hi-IN`, `mr-IN`). AI never interrupts while the user speaks, and users can **Interrupt**, **Mute**, **Send**, or **End Call** anytime—with full text fallback underneath.
- **Persistent Server-Side Memory:** Profile facts, eligibility verdicts, selected scheme, cross-scheme document states, and per-scheme application progress persist in Neon Postgres across sessions and reloads.
- **Dynamic Inline Timeline Components:**
  - **Inline Scheme Cards:** Benefits, official clause citations explaining why you qualify, required document counts, deadlines, and one-click document preparation.
  - **Two-Way Synced Document Checklist:** Powered by a topological document prerequisite DAG (`buildActionPlan`), maintaining strictly separate **Availability** (`Available`, `Missing`, `Not confirmed`) and **Verification** (`Unverified`, `Verification pending`, `Verified`, `Rejected`) states. Handles one-by-one Yes/No confirmation, multi-document utterances (*"I have Aadhaar and bank passbook, no income certificate"*), ambiguity clarification (*"I think I have it"*), and consented file upload verification (`POST /api/chat/document/verify` with binary magic-byte inspection).
  - **Conversational Application Guide:** Interactive preparation checklist clearly separating what Schemio AI helps prepare vs. what must be submitted on the official government portal, with user-confirmed reference number tracking.
  - **Human-in-the-Loop Action Plans (`/copilot/review`, `/plan/[token]`):** Printable, QR-linked verified action plan snapshots with full audit trails.

### 2. Deterministic Tri-State Rule Engine & QA Sandbox (`/evaluate`)
- Pure tri-state evaluation (`ELIGIBLE`, `INSUFFICIENT_INFO`, `INELIGIBLE`) against versioned JSON rule trees with official clause citations—LLMs never invent or override verdicts.
- Information-gain follow-up selector (`selectNextQuestions`) asks only the single highest-impact missing question at a time.
- Pivot engine (`findPivots`) surfaces stronger alternative schemes whenever a citizen hits a hard exclusion.

### 3. Illustrated Citizen Dashboard & Scheme Detail Pages (`/dashboard`, `/schemes/[slug]`)
- **12 Custom Minimalist Flat-Vector SVG Illustrations** tailored to each scheme (farmers, scholarships, women's DBT, disability pensions, assistive devices, transit passes, micro-business loans) for crisp, zero-latency rendering.
- Dynamic **EN / हिं / मरा** language switcher synced to user profile and `localStorage`.
- Dedicated `/schemes/[slug]` pages with scheme overview, rule-by-rule eligibility trace, Step-0 ordered document checklist, step-by-step instructions, and click-to-load privacy-enhanced YouTube tutorials.

### 4. Role-Gated Admin Scholarship Studio & Proactive Alerts (`/dashboard`, `/alerts`)
- Verified admin accounts unlock **Admin Studio** on the dashboard to publish new scholarships/schemes with structured eligibility rules, required documents, application steps, YouTube walkthroughs, and custom uploaded card images or SVG presets.
- Newly published schemes immediately appear across all citizen dashboards and Co-Pilot evaluations, and automatically run `matchAndNotify()` to send idempotent SMS/WhatsApp alerts to eligible citizens.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 15 (App Router, React 19, TypeScript) |
| Styling & Motion | Tailwind CSS v4, Motion (`motion/react`), Lucide Icons, Kokonut UI |
| Database & ORM | Neon Serverless PostgreSQL + Prisma ORM v6 (`pg_advisory_xact_lock`) |
| AI & Voice | Gemini (`gemini-3.5-flash-lite` via OpenAI-compatible SDK) / Qwen fallback, Sarvam AI STT/TTS + Web Speech API |
| Auth & Security | Email/Password (`bcryptjs` cost-12), Google OAuth 2.0 PKCE, CSPRNG SHA-256 sessions, Zod validation |
| Alerts | Twilio SMS & WhatsApp (with built-in mock provider & webhook signature verification) |
| Testing | Vitest (44 test files, 207 unit & integration tests) |

---

## Local Development

### Prerequisites
- Node.js 20+
- A [Neon PostgreSQL](https://neon.tech) database

### Setup

```bash
# 1. Install dependencies (automatically runs `prisma generate`)
npm install

# 2. Configure environment variables
cp .env.example .env
# Fill in DATABASE_URL, DATABASE_URL_UNPOOLED, AUTH_SECRET, and GEMINI_API_KEY

# 3. Push Prisma schema to Neon & seed official schemes
npm run db:push
npm run db:seed

# 4. Start the development server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Next.js development server |
| `npm run build` | Generate Prisma client & build production bundle |
| `npm run typecheck` | Run strict TypeScript check (`tsc --noEmit`) |
| `npm test` | Run all Vitest unit & route tests (44 suites / 207 tests) |
| `npm run evaluate` | Run deterministic persona QA evaluator |
| `npm run db:push` | Sync Prisma schema to Neon Postgres |
| `npm run db:seed` | Seed official scheme rule corpus |

---

## Deployment (Vercel)

Schemio is deployed live at **[https://schemio-kappa.vercel.app](https://schemio-kappa.vercel.app)** using `vercel.json` (60s serverless function duration for AI & alert routes) and automated `prisma generate` during install/build.

To deploy your own instance:
1. Import the repository on [vercel.com/new](https://vercel.com/new) (Framework Preset: **Next.js**).
2. Add required environment variables from `.env.example` (`DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `AUTH_SECRET`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `NEXT_PUBLIC_APP_URL`).
3. Add optional integrations as needed (`GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET`, `SARVAM_API_KEY`, `TWILIO_*`, `ADMIN_EMAILS`).
4. Deploy and run `npm run db:push && npm run db:seed` against your Neon database.

---

## License

Built for hackathon demonstration and citizen welfare accessibility.
