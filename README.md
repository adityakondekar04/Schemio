# Schemio — Voice-First AI Government Scheme Co-Pilot

> **Making government welfare schemes and scholarships as simple to access as having a phone conversation.**

Millions of eligible Indian citizens miss out on government schemes and scholarships every year—not because they don't qualify, but because eligibility clauses are buried across fragmented portals, document prerequisites are unclear, and language barriers make navigation difficult.

**Schemio** combines a **voice-first multilingual AI Co-Pilot** (English, Hindi, Marathi) with a **deterministic, citation-backed rule engine** so citizens get verified eligibility answers, live document preparation checklists, step-by-step application guidance, and proactive SMS/WhatsApp alerts—without hallucinated eligibility or confusing forms.

---

## Core Features

### 1. Voice-First Conversational AI Co-Pilot (`/copilot`)
- **Phone-Call Voice Mode:** Triggered directly from the chat composer's **Voice** button. Supports real speech input (`SpeechRecognition` / Sarvam AI STT) with live waveform energy metering, real spoken AI replies (Sarvam AI TTS / browser `speechSynthesis` in `en-IN`, `hi-IN`, `mr-IN`), natural turn-taking (AI never interrupts while you speak), instant **Interrupt**, **Mute**, and **End Call** controls, plus seamless text fallback.
- **Persistent Server-Side Context & Memory:** Stores user profile facts, eligibility verdicts, selected scheme, cross-scheme document availability/verification states, and per-scheme application progress in Neon PostgreSQL.
- **Dynamic Inline Conversation Components:**
  - **Inline Scheme Cards:** Benefits, official rule citations explaining why you qualify, required document counts, deadlines, and one-click document preparation.
  - **Two-Way Synced Document Checklist:** Powered by a topological document prerequisite DAG (`buildActionPlan`), maintaining strictly separate **Availability** (`Available`, `Missing`, `Not confirmed`) and **Verification** (`Unverified`, `Verification pending`, `Verified`, `Rejected`) states. Supports one-by-one Yes/No confirmation, multi-document natural utterances (*"I have Aadhaar and bank passbook, no income certificate"*), ambiguity clarification (*"I think I have it"*), and consented file upload verification (`POST /api/chat/document/verify` with binary magic-byte inspection).
  - **Conversational Application Guide:** Step-by-step preparation checklist clearly separating AI assistance from actions completed on the official government portal, with optional user-confirmed reference number tracking.
  - **Human-in-the-Loop Review (`/copilot/review` & `/plan/[token]`):** Printable, QR-linked verified action plan snapshots with audit trails.

### 2. Deterministic Tri-State Rule Engine & QA Sandbox (`/evaluate`)
- Pure, deterministic tri-state evaluation (`ELIGIBLE`, `INSUFFICIENT_INFO`, `INELIGIBLE`) against versioned JSON rule trees with exact clause citations—LLMs never invent or override verdicts.
- Information-gain follow-up question selector (`selectNextQuestions`) asks only the single highest-impact missing question at a time.
- Alternative pivot engine (`findPivots`) suggests stronger schemes when a citizen hits a hard exclusion.

### 3. Citizen Dashboard & Scheme Detail Pages (`/dashboard`, `/schemes/[slug]`)
- Custom **minimalist flat-vector SVG illustrations** tailored to each scheme (farmers, scholarships, women's DBT, disability pensions, assistive devices, transit passes, micro-business loans).
- Dynamic **EN / हिं / मरा** language switcher synced to user profile & `localStorage`.
- Dedicated `/schemes/[slug]` pages with scheme overview, rule-by-rule eligibility breakdown, Step-0 ordered document checklist, step-by-step application instructions, and click-to-load privacy-enhanced YouTube tutorials.

### 4. Role-Gated Admin Scholarship Studio & Proactive Alerts (`/dashboard`, `/alerts`)
- Verified admin accounts see **Admin Studio** right on the dashboard to publish new scholarships/schemes with structured eligibility rules, required documents, application steps, YouTube guide URL, and custom card images or SVG presets.
- Newly published schemes immediately appear across all citizen dashboards and Co-Pilot evaluations, and automatically run `matchAndNotify()` to send idempotent SMS/WhatsApp alerts to eligible citizens.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Framework | Next.js 15 (App Router, React 19, TypeScript) |
| Styling & Motion | Tailwind CSS v4, Motion (`motion/react`), Lucide Icons, Kokonut UI |
| Database & ORM | Neon Serverless PostgreSQL + Prisma ORM v6 (with `pg_advisory_xact_lock`) |
| AI & Voice | Gemini (`gemini-3.5-flash-lite` via OpenAI-compatible SDK) / Qwen fallback, Sarvam AI STT/TTS + Web Speech API |
| Auth & Security | Email/Password (`bcryptjs` cost-12), Google OAuth 2.0 PKCE, CSPRNG SHA-256 sessions, Zod validation |
| Alerts | Twilio SMS & WhatsApp (with built-in mock provider & webhook signature verification) |
| Testing | Vitest (44 test suites, 207 unit & integration tests) |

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
| `npm test` | Run all Vitest unit & route tests |
| `npm run evaluate` | Run deterministic persona QA evaluator |
| `npm run db:push` | Sync Prisma schema to Neon Postgres |
| `npm run db:seed` | Seed official scheme rule corpus |

---

## Deploying to Vercel

1. **Import Repository:** Go to [vercel.com/new](https://vercel.com/new), import the `Schemio` GitHub repository, and select the `main` branch.
2. **Framework Preset:** Vercel auto-detects **Next.js** (configured via `vercel.json` with 60s function timeouts for AI & alert routes, and `postinstall`/`build` automatically run `prisma generate`).
3. **Configure Environment Variables** in **Vercel → Project Settings → Environment Variables**:
   - **Required:**
     - `DATABASE_URL` — Neon pooled connection string (`?sslmode=require`)
     - `DATABASE_URL_UNPOOLED` — Neon direct connection string
     - `AUTH_SECRET` — Random 32-byte base64 secret (`openssl rand -base64 32`)
     - `NEXT_PUBLIC_APP_URL` — Your production Vercel URL (e.g. `https://schemio.vercel.app`)
   - **AI Co-Pilot (recommended):**
     - `GEMINI_API_KEY` — Gemini API key
     - `GEMINI_MODEL` — `gemini-3.5-flash-lite`
   - **Optional Integrations:**
     - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (add `https://<your-domain>/api/auth/google/callback` to Google Cloud Console Authorized Redirect URIs)
     - `SARVAM_API_KEY` (for Sarvam Indian-language STT/TTS; browser Web Speech API works automatically if unset)
     - `SMS_PROVIDER` / `WHATSAPP_PROVIDER` (`mock` or `twilio`), `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_SMS_FROM`, `TWILIO_WHATSAPP_FROM`
     - `ADMIN_TRIGGER_SECRET`, `ADMIN_EMAILS`
4. **Deploy:** Click **Deploy**. After the first deploy, update `NEXT_PUBLIC_APP_URL` to your assigned `https://*.vercel.app` URL (and redeploy once so OAuth callbacks and plan links use your production domain).
5. **Seed Production Database** (if using a fresh Neon branch):
   ```bash
   npm run db:push
   npm run db:seed
   ```

---

## License

Built for hackathon demonstration & citizen welfare accessibility.
