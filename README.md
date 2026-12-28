<div align="center">
  <img src="./public/schemio-logo.svg" alt="Schemio" width="44" height="44" />
  <h1>Schemio</h1>
  <p>
    Voice-first co-pilot for Indian government schemes and scholarships in English, Hindi, and Marathi.<br />
    Natural conversation paired with a deterministic, citation-backed rule engine.
  </p>
  <p>
    <a href="https://schemio-kappa.vercel.app"><strong>Live App</strong></a> &nbsp;&middot;&nbsp;
    <a href="https://schemio-kappa.vercel.app/copilot">Co-Pilot</a> &nbsp;&middot;&nbsp;
    <a href="https://schemio-kappa.vercel.app/evaluate">Rule Sandbox</a> &nbsp;&middot;&nbsp;
    <a href="#demos">Demo Videos</a> &nbsp;&middot;&nbsp;
    <a href="#local-development">Local Setup</a>
  </p>
</div>

<p align="center">
  <a href="https://drive.google.com/file/d/1eRKxyECt7y4wna1WJ_5pB6_QTyz7QI8R/view?usp=sharing">
    <img src="./public/thumbnails/schemio-hook.gif" alt="Schemio launch preview — click to watch 1080p intro with audio" width="100%" />
  </a>
  <br />
  <sub>
    Click the preview to watch the <a href="https://drive.google.com/file/d/1eRKxyECt7y4wna1WJ_5pB6_QTyz7QI8R/view?usp=sharing">1080p launch intro with audio</a> &middot;
    Testing live? Use <a href="https://schemio-kappa.vercel.app/signup">Sign Up</a> with email and mobile instead of Google OAuth.
  </sub>
</p>

---

## Demos

Click any thumbnail to open the video directly ([all Drive files](https://drive.google.com/drive/folders/1OoD7Q-_Q9De5wL4OgpgisuIeZtrgInwp?usp=sharing)).

<p align="center">
  <a href="https://drive.google.com/file/d/17qr5fpv8rcfUrSDU_kidEkh3pbUI1fID/view?usp=sharing">
    <img src="./public/thumbnails/copilot-admin.jpg" alt="AI Co-Pilot & Admin Studio walkthrough (06:57)" width="100%" />
  </a>
  <br />
  <sub>
    <strong>AI Co-Pilot &amp; Admin Studio</strong> (06:57) — End-to-end eligibility conversation, two-way document checklist, file verification, and Admin Studio scheme publishing.
  </sub>
</p>

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="https://drive.google.com/file/d/1oyObNj8IlFLDMFsJEf9DpLoqHSSpsHhb/view?usp=sharing">
        <img src="./public/thumbnails/marathi-voice.jpg" alt="Marathi Voice Co-Pilot demo (04:24)" width="100%" />
      </a>
      <br />
      <strong><a href="https://drive.google.com/file/d/1oyObNj8IlFLDMFsJEf9DpLoqHSSpsHhb/view?usp=sharing">Marathi Voice Co-Pilot</a></strong> (04:24)<br />
      <sub>Hands-free phone-call mode in Marathi (मराठी) with turn-taking and spoken responses.</sub>
    </td>
    <td width="50%" valign="top">
      <a href="./Initial%20Product%20Explanation.mp4">
        <img src="./public/thumbnails/product-overview.jpg" alt="Product Overview walkthrough" width="100%" />
      </a>
      <br />
      <strong><a href="./Initial%20Product%20Explanation.mp4">Product Overview</a></strong><br />
      <sub>Citizen dashboard, scheme detail guides, Step-0 document order, and rule sandbox.</sub>
    </td>
  </tr>
</table>

<br />

<table>
  <tr>
    <td width="240" align="center" valign="middle">
      <img src="./7e7520ba-0597-4f12-b4e7-84453b574b63.jpg" alt="Automated WhatsApp eligibility alert sent via Twilio" width="220" />
    </td>
    <td valign="middle">
      <strong>Proactive WhatsApp &amp; SMS Alerts</strong>
      <p>
        When an admin publishes a new scheme or scholarship in Admin Studio, <code>matchAndNotify()</code> evaluates existing citizen profiles against the new rule tree and sends idempotent WhatsApp and SMS notifications to eligible subscribers.
      </p>
      <p>
        Try it at <a href="https://schemio-kappa.vercel.app/alerts">schemio-kappa.vercel.app/alerts</a>.
      </p>
    </td>
  </tr>
</table>

---

## How It Works

Schemio separates language understanding from eligibility decisions. Gemini (with Qwen fallback) extracts structured citizen facts from voice or text in English, Hindi, and Marathi; a deterministic tri-state rule engine (`ELIGIBLE`, `INSUFFICIENT_INFO`, `INELIGIBLE`) evaluates versioned JSON rule trees against those facts with exact clause citations. The LLM never invents or overrides verdicts.

```mermaid
flowchart LR
    U["Citizen (EN / HI / MR)"] --> UI["Voice & Chat Co-Pilot<br/>Phone-Call FSM + Inline Cards"]
    UI --> TURN["POST /api/chat/turn<br/>Advisory-Locked Tx"]
    TURN --> NLU["Gemini / Qwen NLU"]
    NLU --> ENG["Deterministic Rule Engine<br/>& Document DAG"]
    ENG --> DB[("Neon Postgres<br/>Prisma ORM")]
    TURN --> VER["POST /api/chat/document/verify<br/>Magic-Byte Check"]
    ADM["Admin Studio"] --> PUB["POST /api/admin/schemes/create"]
    PUB --> DB
    PUB --> NOTIFY["matchAndNotify()<br/>Twilio SMS & WhatsApp"]
```

### Core Capabilities

- **Phone-call voice mode (`/copilot`):** Driven by a pure turn-taking FSM (`src/lib/voice/call-fsm.ts`), Sarvam AI STT/TTS with Web Speech API fallback (`en-IN`, `hi-IN`, `mr-IN`), and live RMS waveform metering. Supports interrupt, mute, send, and full text fallback.
- **Persistent sessions & inline workflows:** Profile facts, eligibility verdicts, cross-scheme document state, and application progress persist in Neon Postgres. Document tracking keeps availability (`Available`, `Missing`, `Not confirmed`) strictly separate from verification (`Unverified`, `Pending`, `Verified`, `Rejected`) and inspects uploaded files by magic bytes.
- **Rule engine & QA sandbox (`/evaluate`):** Evaluates official rule trees with clause citations, asks only the single highest-information-gain missing question (`selectNextQuestions`), pivots to eligible alternatives on hard exclusions (`findPivots`), and verifies 5 reference personas in the live sandbox.
- **Dashboard, scheme guides & printable plans (`/dashboard`, `/schemes/[slug]`, `/plan/[token]`):** 12 custom flat-vector scheme illustrations, EN/HI/MR switcher, Step-0 topological document checklists, QR-linked verified action plans, and role-gated Admin Studio publishing.

---

## Live Routes

| Route | Purpose | Live URL |
| --- | --- | --- |
| `/` | Landing page & prompt handoff | [schemio-kappa.vercel.app](https://schemio-kappa.vercel.app) |
| `/copilot` | Voice-first AI co-pilot, inline scheme cards & document checklist | [schemio-kappa.vercel.app/copilot](https://schemio-kappa.vercel.app/copilot) |
| `/dashboard` | Citizen scheme catalog, EN/HI/MR switcher & Admin Studio | [schemio-kappa.vercel.app/dashboard](https://schemio-kappa.vercel.app/dashboard) |
| `/schemes/[slug]` | Rule trace, ordered document prerequisites & application guide | [schemio-kappa.vercel.app/schemes/pm-kisan](https://schemio-kappa.vercel.app/schemes/pm-kisan) |
| `/alerts` | SMS and WhatsApp eligibility alert subscriptions | [schemio-kappa.vercel.app/alerts](https://schemio-kappa.vercel.app/alerts) |
| `/evaluate` | Deterministic persona QA sandbox with citation checks | [schemio-kappa.vercel.app/evaluate](https://schemio-kappa.vercel.app/evaluate) |

---

## Tech Stack

| Layer | Choices |
| --- | --- |
| App | Next.js 15 (App Router), React 19, TypeScript 5.8 |
| UI & Motion | Tailwind CSS v4, Motion (`motion/react`), Lucide Icons |
| Database | Neon Serverless PostgreSQL, Prisma ORM v6 (`pg_advisory_xact_lock`) |
| AI & Voice | Gemini (`gemini-3.5-flash-lite`) / Qwen fallback, Sarvam AI STT & TTS, Web Speech API |
| Auth & Validation | Email/password (`bcryptjs`), Google OAuth 2.0 PKCE, SHA-256 sessions, Zod |
| Notifications | Twilio SMS & WhatsApp with mock mode and webhook signature verification |
| Testing | Vitest (44 test suites, 207 tests) |

---

## Local Development

Requires **Node.js 20+** and a [Neon PostgreSQL](https://neon.tech) database.

```bash
npm install
cp .env.example .env
# Set DATABASE_URL, DATABASE_URL_UNPOOLED, AUTH_SECRET, and GEMINI_API_KEY in .env

npm run db:push
npm run db:seed
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

### Scripts

| Command | Action |
| --- | --- |
| `npm run dev` | Start local development server |
| `npm run build` | Generate Prisma client and build production bundle |
| `npm run typecheck` | Run TypeScript check (`tsc --noEmit`) |
| `npm test` | Run Vitest suites (44 files, 207 tests) |
| `npm run evaluate` | Run deterministic persona QA evaluator |
| `npm run db:push` | Push Prisma schema to Neon |
| `npm run db:seed` | Seed official scheme rule corpus |

---

## Deployment

Deployed on Vercel at [schemio-kappa.vercel.app](https://schemio-kappa.vercel.app) using `vercel.json` (60s serverless timeout for AI and notification routes).

1. Import the repo on [vercel.com/new](https://vercel.com/new) with the **Next.js** preset.
2. Set required env vars from `.env.example`: `DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `AUTH_SECRET`, `GEMINI_API_KEY`, `GEMINI_MODEL`, `NEXT_PUBLIC_APP_URL`.
3. Optionally add `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `SARVAM_API_KEY`, `TWILIO_*`, and `ADMIN_EMAILS`.
4. Run `npm run db:push && npm run db:seed` against your database.
