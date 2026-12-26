# Schemio — Features & System Architecture

> **Project:** Schemio (Scheme Discovery & Application Planning Agent)  
> **Team:** TECH-AROSA | **PSID:** HLT-AG-26  
> **Tagline:** Turning scattered government rules into a verified, accessible 5-minute action plan.

---

## 1. Finalized Technology Stack

| Layer | Technology | Role in Schemio |
| :--- | :--- | :--- |
| **Frontend & Full-Stack Framework** | **Next.js (App Router) + React + TypeScript + Tailwind CSS** | Unified full-stack web app: Split-Screen Co-Pilot UI, accessible WCAG components, API Route Handlers, Server Actions, and `/evaluate` sandbox. |
| **Database** | **Neon DB (Serverless PostgreSQL)** + Drizzle/Prisma ORM | Stores versioned scheme rules, user sessions, HITL-verified profiles, audit logs, WhatsApp opt-in subscriptions, and notification delivery logs. |
| **Voice AI (STT & TTS)** | **Sarvam AI** (Speech-to-Text + Text-to-Speech) | High-accuracy Indian-language voice conversations in **English, Hindi, and Marathi** (plus code-mixed speech like Hinglish/Marathi-English), replacing brittle browser-only speech APIs. |
| **LLM (NLU & Phrasing)** | **Qwen** (via OpenAI-compatible API / DashScope / OpenRouter / self-hosted) | Extracts structured JSON facts from user text/transcripts and generates friendly, localized explanations & "Why I'm asking" copy. **Never makes eligibility decisions.** |
| **Deterministic Reasoning** | **Pure TypeScript Rule Engine + Document DAG** | Runs strict `ELIGIBLE` / `INELIGIBLE` / `INSUFFICIENT_INFO` evaluation with official citations, info-gain question ranking, and dependency-ordered checklists. |
| **Proactive Alerts** | **Twilio API for WhatsApp (Twilio Sandbox)** | Dispatches opt-in WhatsApp alerts with rule proof and deep checklist links whenever a new eligible scheme is added (with an optional local `mock` preview mode). |

---

## 2. Complete Feature List

### A. Conversational Intake, Sarvam Voice & Adaptive Discovery
1. **Multilingual Voice & Text Input (EN / HI / MR)**: Users speak naturally or type in English, Hindi, or Marathi. Audio is recorded in the browser and processed server-side via **Sarvam AI STT**, and responses can be read aloud via **Sarvam AI TTS**.
2. **Fact-Only Qwen NLU Extractor**: Qwen parses raw user messages/transcripts into typed profile facts (age, state, annual income, disability type & percentage, occupation, asset ownership, existing certificates) with confidence and source quotes—structurally isolated from eligibility logic.
3. **Adaptive Minimal Questioning (2–3 Smart Questions)**: Instead of static 30-field forms, an Info-Gain selector dynamically asks only the single highest-impact missing question that eliminates or confirms the most candidate schemes at once.
4. **"Why I'm Asking" Transparency Tags**: Every follow-up question shows *which* schemes depend on it and why that fact matters (e.g., *"Needed to check exclusion rules for Sanjay Gandhi Niradhar & PM-KISAN"*).
5. **Split-Screen Co-Pilot UI**: Left pane handles voice/text conversation and quick-tap chips; right pane live-updates extracted facts, matched schemes, official citations, and action steps.

### B. Deterministic Eligibility & Zero-Hallucination Verification
6. **Strict Tri-State Rule Engine**: Evaluates structured facts against versioned, dated official JSON rule snapshots to produce deterministic verdicts:
   - `ELIGIBLE`
   - `INELIGIBLE`
   - `INSUFFICIENT_INFO`
7. **Hidden Fine-Print Exclusion Detection**: Explicitly evaluates commonly missed disqualifiers such as 4-wheeler ownership, government employment, income-tax payer status, family income caps, or cooldown/waiting periods.
8. **Exact Official Citations & Snapshot Freshness**: Every satisfied or failed rule displays the exact clause, official portal/GR source URL, and last-verified date.
9. **Fixable Gaps & Alternative Scheme Pivots**: When a user is `INELIGIBLE`, explains the exact failing clause, distinguishes permanent vs. fixable blockers (e.g., missing UDID or unseeded bank account), and pivots to alternative schemes they *do* qualify for.

### C. Accessibility & PwD-First Experience
10. **Voice-First Mode (Sarvam AI STT/TTS)**: Tap-to-speak microphone with automatic read-aloud of questions, verdicts, and checklist steps in natural Indian voices (English, Hindi, Marathi).
11. **WCAG High-Contrast & Low-Effort Navigation**: High-contrast theme toggle, large single-tap answer chips, generous tap targets, and full keyboard-only navigation with ARIA support.
12. **Caregiver Mode**: Adapts prompts and pronouns (*"Who are you helping today?"*) so family members, NGO volunteers, or CSC operators can assist citizens smoothly.
13. **Disability-Percentage Routing**: Automatically branches scheme eligibility and pension/aid tiers based on official disability thresholds (**40% benchmark disability** vs. **80% severe disability**).
14. **Online vs. In-Person Step Tags**: Clearly tags every checklist step as **`100% Online`** or **`In-Person Office Visit Required`** so PwDs and seniors avoid unnecessary, exhausting trips to government offices.

### D. Dependency-Aware Action Planner & Human-in-the-Loop (HITL)
15. **Document Dependency Graph (DAG)**: Sequences documents in topological prerequisite order—placing foundational blockers like **Step 0: UDID Card** or **Aadhaar–Bank Seeding** before scheme application.
16. **Deadline-Backward Timeline & Slow-Certificate Warnings**: Computes realistic lead times for slow certificates (income, domicile, caste, disability board assessment) and warns early if an upcoming scheme deadline is at risk.
17. **Human Verification Gate (Pre-Flight Review)**: Locks final checklist export until the user or caregiver reviews, edits (if needed), and explicitly confirms every extracted fact.
18. **Exportable Pre-Flight Kit (PDF / Printable Plan)**: Generates a clean, ready-to-apply summary containing verified facts, cited eligibility verdicts, ordered document steps, visit tags, and official application links.
19. **Verifiable Audit Log**: Persists the exact scheme rule version, predicate evaluation trace, timestamps, and explicit human approval record in **Neon DB**.

### E. Proactive Discovery — WhatsApp Notification System
20. **Opt-In Verified Profile Subscription**: After approving their Pre-Flight Review, users can opt in with their WhatsApp number and preferred language (`EN` / `HI` / `MR`) to stay notified of future schemes.
21. **New Scheme Watcher & Deterministic Batch Matcher**: Whenever a new verified scheme rule is published to Neon DB, a matcher re-runs the deterministic rule engine across opted-in profiles—triggering alerts *only* for confirmed `ELIGIBLE` matches.
22. **Rich WhatsApp Alert with Rule Proof & Checklist Deep Link**: Dispatches a localized WhatsApp message summarizing the scheme benefit, why the user qualifies (cited proof), Online/Visit tag, and a direct link to their pre-filled checklist.
23. **Delivery Tracking & One-Reply Opt-Out (`STOP`)**: Tracks delivery status in Neon DB and handles `STOP` / `UNSUBSCRIBE` webhook replies to immediately pause notifications.

### F. Demo, QA & Judge Evaluation
24. **5-Persona Evaluation Sandbox (`/evaluate`)**: Built-in interactive dashboard that runs 5 realistic citizen personas (e.g., 40% vs. 80% PwD citizen, Caregiver assisting an elderly parent, asset-excluded applicant, missing-UDID applicant, Marathi voice user) through the real rule engine to verify deterministic accuracy, citation coverage, and question count live.

---

## 3. System Architecture Overview

```text
┌────────────────────────────────────────────────────────────────────────────┐
│ 1. PRESENTATION & ACCESSIBILITY LAYER (Next.js App Router + Tailwind CSS)  │
│  • /              Split-Screen Co-Pilot (Sarvam Voice + Chat + Live Rules) │
│  • /plan/[id]     HITL Fact Review Gate + Ordered Action Plan + PDF Export │
│  • /alerts        WhatsApp Opt-In, Subscription Manager & Demo Trigger     │
│  • /evaluate      5-Persona Automated QA & Judge Sandbox                   │
└───────────────────────────────────┬────────────────────────────────────────┘
                                    │ Next.js Route Handlers / Server Actions
                                    ▼
┌────────────────────────────────────────────────────────────────────────────┐
│ 2. AI EDGE SERVICES (Strictly Isolated from Eligibility Logic)             │
│  • Sarvam AI Proxy (/api/voice/stt, /api/voice/tts)  -> EN / HI / MR Audio │
│  • Qwen NLU Extractor (/api/extract)                 -> Strict JSON Facts  │
└───────────────────────────────────┬────────────────────────────────────────┘
                                    ▼
┌────────────────────────────────────────────────────────────────────────────┐
│ 3. DETERMINISTIC CORE ENGINE (Pure TypeScript — Zero LLM Calls)            │
│  • Rule Engine:        evaluateSchemes(facts, rules) -> PASS/FAIL/UNKNOWN  │
│  • Info-Gain Selector: selectNextQuestion(unknowns)  -> Top 1–3 Qs + Why   │
│  • Document Planner:   buildActionPlan(scheme, facts)-> DAG + Timeline     │
└───────────────────┬────────────────────────────────────┬───────────────────┘
                    ▼                                    ▼
┌────────────────────────────────────┐  ┌────────────────────────────────────┐
│ 4. NEON DB (Serverless PostgreSQL) │  │ 5. WHATSAPP NOTIFICATION PIPELINE  │
│  • schemes (versioned JSON rules)  │  │  • Publish Scheme / Cron Trigger   │
│  • sessions & audit_logs           │  │  • Batch Deterministic Matcher     │
│  • alert_subscriptions             │  │  • Twilio WhatsApp SDK Adapter   │
│  • whatsapp_notifications          │  │  • Webhooks (Status / STOP)      │
└────────────────────────────────────┘  └────────────────────────────────────┘
```

---

## 4. How to Implement the WhatsApp Notification System

### Step 1: Twilio Sandbox for WhatsApp Setup (Chosen Provider)
We will use **Twilio Sandbox for WhatsApp** via the official `twilio` Node.js SDK, wrapped behind a clean adapter (`src/lib/whatsapp/provider.ts`) with an optional `mock` fallback (`WHATSAPP_PROVIDER=twilio|mock`) so the UI preview still works if a user/judge doesn't share a phone number.

**Why Twilio Sandbox:**
- **Fast 5-minute setup:** No Meta Business Verification or pre-approved message templates required during development and demos.
- **Instant multilingual free-form messages:** Supports full localized English, Hindi, and Marathi messages with rule citations and deep checklist links right away.
- **Simple onboarding:** Demo users or judges simply scan a QR code or send `join <sandbox-keyword>` once to the Twilio WhatsApp Sandbox number (`whatsapp:+14155238886`) to activate alerts.

**Required Environment Variables (`.env.local`):**
```bash
WHATSAPP_PROVIDER="twilio"                      # 'twilio' | 'mock'
TWILIO_ACCOUNT_SID="ACxxxxxxxxxxxxxxxxxxxxxxxx"
TWILIO_AUTH_TOKEN="xxxxxxxxxxxxxxxxxxxxxxxxxxxx"
TWILIO_WHATSAPP_FROM="whatsapp:+14155238886"    # Twilio WhatsApp Sandbox sender
TWILIO_SANDBOX_JOIN_CODE="join <your-keyword>"  # Displayed in UI / QR for easy opt-in
NEXT_PUBLIC_APP_URL="https://your-domain.com"   # Used for checklist deep links & status callbacks
```

**Twilio Console Configuration:**
1. Open **Twilio Console → Messaging → Try it out → Send a WhatsApp message** to activate your sandbox and copy your `join <keyword>`.
2. Under **Sandbox Settings**, set:
   - **When a message comes in:** `https://<your-domain>/api/webhooks/whatsapp` (`HTTP POST`) — handles `STOP` / `UNSUBSCRIBE` replies.
   - **Status callback URL:** `https://<your-domain>/api/webhooks/whatsapp/status` (`HTTP POST`) — tracks `sent`, `delivered`, `read`, and `failed` receipts.

---

### Step 2: Neon DB Schema for WhatsApp Alerts

Add these core tables in Neon DB (via Drizzle ORM or Prisma):

```sql
-- 1. Opted-in citizen profiles (only created after explicit HITL approval + consent)
CREATE TABLE alert_subscriptions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  phone_e164          TEXT NOT NULL UNIQUE,          -- e.g. "+919876543210"
  preferred_language  TEXT NOT NULL DEFAULT 'en',    -- 'en' | 'hi' | 'mr'
  caregiver_mode      BOOLEAN NOT NULL DEFAULT FALSE,
  verified_facts      JSONB NOT NULL,                -- Human-approved profile JSON
  consent_given_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  opted_out_at        TIMESTAMPTZ,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Versioned official government schemes
CREATE TABLE schemes (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug                TEXT NOT NULL UNIQUE,
  name                TEXT NOT NULL,
  version             INTEGER NOT NULL DEFAULT 1,
  last_verified_date  DATE NOT NULL,
  rules_json          JSONB NOT NULL,                -- Deterministic predicates & exclusions
  citations_json      JSONB NOT NULL,                -- Official source clauses & URLs
  documents_json      JSONB NOT NULL,                -- Required document IDs & deadlines
  is_active           BOOLEAN NOT NULL DEFAULT TRUE,
  published_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Idempotent WhatsApp dispatch & delivery log
CREATE TABLE whatsapp_notifications (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id     UUID NOT NULL REFERENCES alert_subscriptions(id) ON DELETE CASCADE,
  scheme_id           UUID NOT NULL REFERENCES schemes(id) ON DELETE CASCADE,
  scheme_version      INTEGER NOT NULL,
  status              TEXT NOT NULL,                 -- 'queued' | 'sent' | 'delivered' | 'read' | 'failed' | 'simulated'
  provider            TEXT NOT NULL DEFAULT 'twilio', -- 'twilio' | 'mock'
  provider_message_id TEXT,                           -- Twilio Message SID (SM...)
  matched_proof_json  JSONB NOT NULL,                -- Exact passed rules + citations
  checklist_token     TEXT NOT NULL,                 -- Token for deep link /plan/[token]
  message_preview     TEXT NOT NULL,
  error_message       TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at             TIMESTAMPTZ,
  UNIQUE (subscription_id, scheme_id, scheme_version) -- Prevents duplicate alerts
);
```

---

### Step 3: End-to-End Implementation Flow

#### 1. Opt-In & Consent Capture (`POST /api/alerts/subscribe`)
- Triggered only **after** the user passes the **Human Verification Gate** (so unverified/hallucinated facts are never saved).
- Guides the user through the one-time Twilio Sandbox activation (shows a click-to-WhatsApp link `https://wa.me/14155238886?text=join%20<keyword>` + QR code).
- Validates the phone number in E.164 format (`+91...`), stores `verified_facts` + `preferred_language` + `consent_given_at` in `alert_subscriptions`.
- Sends an immediate **Welcome Confirmation** message via Twilio (`to: "whatsapp:+91..."`) explaining how alerts work and how to reply `STOP` anytime.

#### 2. New Scheme Trigger (`POST /api/admin/schemes/publish` & Optional Cron)
- When a new scheme (or updated rule version) is inserted into `schemes`:
  - **Live Demo Path:** Provide a **"Simulate New Scheme Launch"** trigger in `/alerts` (or an admin route protected by a secret header) so you can demonstrate an instant real-time WhatsApp ping during your presentation.
  - **Production Path:** Pair with a scheduled trigger (e.g., **Vercel Cron** calling `POST /api/cron/match-schemes`) to process newly ingested schemes asynchronously in batches.

#### 3. Deterministic Batch Matching (`src/lib/alerts/matcher.ts`)
- Fetch all active `alert_subscriptions` where `is_active = true` and no row exists in `whatsapp_notifications` for `(subscription_id, scheme_id, scheme_version)`.
- For each subscriber, run the **same pure TypeScript rule engine** used by the web Co-Pilot:
  ```ts
  const result = evaluateScheme(subscription.verifiedFacts, scheme.rulesJson);
  if (result.verdict === "ELIGIBLE") {
    // Only dispatch on 100% deterministic ELIGIBLE verdicts (never INSUFFICIENT_INFO)
  }
  ```
- Generate a short signed/random `checklist_token` linking to `/plan/[token]` so the citizen lands directly on their pre-filled checklist without re-entering data.

#### 4. Localized Message Dispatch via Twilio (`src/lib/whatsapp/twilio.ts`)
Format a concise, trustworthy message in the subscriber's language (`EN` / `HI` / `MR`) and dispatch using the `twilio` SDK:
- **Header:** New Eligible Scheme Match on Schemio
- **Body:**
  - Scheme Name & Key Benefit (e.g., *₹1,500/month pension*)
  - **Verified Match Proof:** 1–2 matched rules + official source date (e.g., *Disability ≥ 40%, Income < ₹1,00,000 — Verified 2026*)
  - **Application Mode:** `100% Online` or `Office Visit Needed` + Step-0 warning if UDID/bank seeding is needed
  - **Direct Action Link:** `https://your-domain.com/plan/<checklist_token>`
  - **Opt-out Footer:** *"Reply STOP anytime to pause alerts."*
- Dispatch with the `twilio` SDK and save the returned Twilio `sid` (`SM...`) into `whatsapp_notifications.provider_message_id`:
  ```ts
  const message = await twilioClient.messages.create({
    from: process.env.TWILIO_WHATSAPP_FROM,
    to: `whatsapp:${phoneE164}`,
    body,
    statusCallback: `${process.env.NEXT_PUBLIC_APP_URL}/api/webhooks/whatsapp/status`,
  });
  ```

#### 5. Twilio Webhooks for Delivery Receipts & `STOP` Opt-Out
- **`POST /api/webhooks/whatsapp`** (Inbound Messages):
  - Parses Twilio's `application/x-www-form-urlencoded` body (`From`, `Body`) and verifies the `X-Twilio-Signature` header using `twilio.validateRequest()`.
  - Strips the `whatsapp:` prefix from `From` to match `alert_subscriptions.phone_e164`.
  - If `Body` matches `STOP`, `UNSUBSCRIBE`, `बंद` (Hindi), or `थांबवा` (Marathi), sets `is_active = false` and `opted_out_at = NOW()` in Neon DB and returns a TwiML confirmation reply.
- **`POST /api/webhooks/whatsapp/status`** (Status Callbacks):
  - Verifies `X-Twilio-Signature`, reads `MessageSid` and `MessageStatus` (`sent`, `delivered`, `read`, `failed`), and updates `whatsapp_notifications.status` in Neon DB.

---

### Step 4: Security, Privacy & Reliability Guardrails
- **Explicit Consent Only:** Never subscribe a user automatically; require an unchecked-by-default opt-in checkbox after HITL fact approval.
- **Data Minimization:** Store only the minimal eligibility attributes needed to evaluate rules (never store Aadhaar numbers, bank account numbers, or raw uploaded ID scans).
- **Idempotency:** The `UNIQUE (subscription_id, scheme_id, scheme_version)` constraint ensures a citizen never gets spammed with duplicate WhatsApp messages if a job retries.
- **Zero-Hallucination Guarantee:** WhatsApp alerts are triggered **strictly** by deterministic `ELIGIBLE` outputs—Qwen is never allowed to decide who receives an alert.

---

## 5. Planned Next.js API Route Map

| Route | Purpose |
| :--- | :--- |
| `POST /api/voice/stt` | Proxies recorded audio to **Sarvam AI STT** (EN/HI/MR -> transcript). |
| `POST /api/voice/tts` | Proxies text to **Sarvam AI TTS** (EN/HI/MR -> playable audio). |
| `POST /api/chat/turn` | Runs **Qwen** fact extraction -> **Deterministic Rule Engine** -> **Info-Gain Next Question** -> returns updated state + citations. |
| `POST /api/plan/approve` | Saves HITL-approved facts + audit log in **Neon DB**, computes Document DAG & timeline, returns `/plan/[id]`. |
| `POST /api/alerts/subscribe` | Saves opt-in WhatsApp subscription in **Neon DB** and sends confirmation ping. |
| `POST /api/alerts/trigger` | Publishes/simulates a new scheme, runs deterministic batch matcher, dispatches WhatsApp alerts. |
| `POST /api/webhooks/whatsapp` | Handles inbound Twilio WhatsApp messages (`X-Twilio-Signature` check + multilingual `STOP` opt-outs). |
| `POST /api/webhooks/whatsapp/status` | Receives Twilio delivery status callbacks (`sent`, `delivered`, `read`, `failed`) and updates Neon DB. |
| `GET /api/evaluate` | Executes the 5-persona automated test suite against the live Rule Engine and returns metrics. |
