# Schemio — Detailed Backend Implementation Plan

> **Stack:** Next.js (App Router, TypeScript) · Neon DB (Serverless PostgreSQL + Drizzle ORM) · Qwen LLM (OpenAI-compatible API) · Sarvam AI (STT & TTS for EN/HI/MR) · Twilio API for WhatsApp (Sandbox) · Zod (Runtime Validation)  
> **Reference:** [features.md](./features.md)

---

## 1. Core Architectural Principle: Neuro-Symbolic Isolation

The backend enforces a **strict boundary** between probabilistic AI and deterministic legal/policy evaluation:

```text
[User Audio/Text]
       │
       ▼
┌──────────────────────────────────────────┐
│ Probabilistic Edge (Sarvam AI + Qwen)    │  <-- ONLY translates speech/text <-> JSON facts
│ • Never returns ELIGIBLE / INELIGIBLE    │      and localizes human-friendly phrasing.
└──────────────────┬───────────────────────┘
                   │ Zod-validated FactPatch
                   ▼
┌──────────────────────────────────────────┐
│ Deterministic Core (Pure TypeScript)     │  <-- ZERO LLM calls. 100% unit-testable.
│ 1. Tri-State Rule Engine                 │      Shared by Chat, /evaluate, and WhatsApp Matcher.
│ 2. Info-Gain Question Selector           │
│ 3. Document DAG & Timeline Planner       │
└──────────────────┬───────────────────────┘
                   │
                   ▼
┌──────────────────────────────────────────┐
│ Persistence & Delivery (Neon DB + Twilio)│  <-- Versioned rules, HITL audit logs,
│ • Drizzle ORM on Neon Serverless Postgres│      opt-in profiles & idempotent alerts.
└──────────────────────────────────────────┘
```

---

## 2. Backend Directory Structure

```text
src/
├── app/
│   └── api/
│       ├── voice/
│       │   ├── stt/route.ts               # Audio -> Sarvam AI STT -> transcript
│       │   └── tts/route.ts               # Text  -> Sarvam AI TTS -> audio/wav|mp3
│       ├── chat/
│       │   ├── session/route.ts           # Create/load session (language, caregiverMode)
│       │   └── turn/route.ts              # Qwen extract -> Rule Engine -> Info-Gain Q
│       ├── schemes/
│       │   └── route.ts                   # List active versioned schemes & freshness dates
│       ├── plan/
│       │   ├── approve/route.ts           # HITL fact lock -> Audit Log -> DAG Action Plan
│       │   └── [token]/route.ts           # Fetch verified plan + PDF data by checklist token
│       ├── alerts/
│       │   ├── subscribe/route.ts         # Save opt-in profile -> Twilio welcome message
│       │   ├── trigger/route.ts           # Publish/simulate new scheme -> Batch Matcher
│       │   └── logs/route.ts              # Fetch recent notifications for /alerts UI
│       ├── webhooks/
│       │   └── whatsapp/
│       │       ├── route.ts               # Twilio inbound webhook (STOP / बंद / थांबवा)
│       │       └── status/route.ts        # Twilio status callbacks (sent/delivered/read/failed)
│       └── evaluate/
│           └── route.ts                   # Runs 5-persona QA suite against live Rule Engine
├── db/
│   ├── index.ts                           # Neon serverless connection + Drizzle client
│   ├── schema.ts                          # All PostgreSQL table definitions
│   └── seed.ts                            # Seeds curated schemes, document DAG & sample data
├── data/
│   ├── documents.json                     # Master Document Prerequisite DAG & lead times
│   ├── questions.json                     # Canonical question bank (EN / HI / MR) + chips
│   ├── personas.json                      # 5 evaluation personas + expected assertions
│   └── schemes/                           # One versioned JSON file per government scheme
│       ├── udid-card.json
│       ├── igndps-disability-pension.json
│       ├── sanjay-gandhi-niradhar.json
│       ├── adip-assistive-devices.json
│       ├── nhfdc-divyangjan-loan.json
│       ├── pm-kisan.json
│       ├── majhi-ladki-bahin.json
│       ├── post-matric-pwd-scholarship.json
│       ├── mh-pwd-bus-pass.json
│       └── demo-mh-pwd-skill-grant.json   # Used to demo live "New Scheme Launch" WhatsApp alert
└── lib/
    ├── types/
    │   ├── facts.ts                       # Canonical UserProfileFacts Zod schema & types
    │   ├── rules.ts                       # Rule DSL, Citation, Verdict & Gap types
    │   └── planner.ts                     # Document DAG, Step & Timeline types
    ├── engine/
    │   ├── evaluator.ts                   # Pure tri-state deterministic Rule Engine
    │   ├── infoGain.ts                    # Next-question Info-Gain scorer + "Why" builder
    │   ├── planner.ts                     # Topological sort DAG + deadline-backward timeline
    │   └── pivots.ts                      # Fixable-gap detector + alternative scheme ranker
    ├── ai/
    │   ├── qwen.ts                        # Qwen OpenAI-compatible client & fact extractor
    │   └── sarvam.ts                      # Sarvam AI STT & TTS client (EN/HI/MR)
    ├── whatsapp/
    │   ├── provider.ts                    # Unified adapter ('twilio' | 'mock')
    │   ├── twilio.ts                      # Twilio SDK sender + X-Twilio-Signature validator
    │   ├── templates.ts                   # Localized EN/HI/MR WhatsApp message formatters
    │   └── matcher.ts                     # Deterministic batch matcher for new schemes
    └── evaluate/
        └── runner.ts                      # 5-persona test runner & metric aggregator
```

---

## 3. Canonical Fact Schema (`src/lib/types/facts.ts`)

Every fact extracted by Qwen or edited by the user during HITL review maps to this flat, strongly typed schema (every field is nullable/optional until known):

```ts
export interface UserProfileFacts {
  // Core Demographics
  age?: number;
  gender?: "male" | "female" | "other";
  state?: string;                          // e.g. "Maharashtra"
  residence_area?: "rural" | "urban";
  category?: "general" | "sc" | "st" | "obc" | "nt_vjnt" | "ews";

  // Economic & Household
  annual_family_income_inr?: number;
  is_bpl?: boolean;
  occupation?: "farmer" | "student" | "unemployed" | "self_employed" | "salaried_private" | "salaried_govt" | "homemaker" | "retired";
  owns_agricultural_land?: boolean;
  land_hectares?: number;

  // PwD-Specific Attributes
  has_disability?: boolean;
  disability_percentage?: number;          // Key routing threshold: 40% vs 80%
  disability_type?: "locomotor" | "visual" | "hearing" | "intellectual" | "multiple" | "other";

  // Fine-Print Exclusion Triggers (Catches Hidden Rejections)
  owns_four_wheeler?: boolean;
  is_income_tax_payer?: boolean;
  has_govt_employee_in_family?: boolean;
  receiving_other_state_pension?: boolean;
  months_since_last_aid_received?: number; // Cooldown period check (e.g., ADIP 36 months)

  // Document & Prerequisite Readiness
  has_aadhaar?: boolean;
  has_aadhaar_bank_seeded?: boolean;
  has_udid_card?: boolean;
  has_disability_certificate?: boolean;
  has_income_certificate?: boolean;
  has_domicile_certificate?: boolean;
  has_ration_card?: boolean;
  has_caste_certificate?: boolean;
}

export interface FactProvenance {
  value: unknown;
  source: "llm_extracted" | "chip_selected" | "user_verified";
  evidenceQuote?: string;                  // Verbatim snippet from user message
  confidence?: number;                     // 0..1 from Qwen
  updatedAt: string;
}
```

---

## 4. Deterministic JSON Rule Schema (`src/lib/types/rules.ts`)

Each scheme JSON file is validated at build/seed time with Zod. No arbitrary JavaScript `eval()` is ever used.

### 4.1 Supported Operators & Predicate Structure

```ts
export type RuleOperator =
  | "eq" | "neq"
  | "gt" | "gte" | "lt" | "lte"
  | "in" | "not_in"
  | "is_true" | "is_false";

export interface Citation {
  clauseId: string;                        // e.g. "IGNDPS-2024-S2.1"
  summary: string;                         // Plain English rule description
  sourceTitle: string;                     // e.g. "NSAP Guidelines, MoRD"
  sourceUrl: string;                       // Official .gov.in URL
  verifiedDate: string;                    // ISO date "2026-12-01"
}

export interface AtomicPredicate {
  id: string;
  fact: keyof UserProfileFacts;
  op: RuleOperator;
  value?: string | number | boolean | (string | number)[];
  kind: "eligibility" | "exclusion" | "prerequisite";
  fixable?: boolean;                       // true for missing cert/seeding; false for age/govt job
  fixHint?: string;                        // e.g. "Apply for UDID Card first (15-30 days)"
  citation: Citation;
}

export type RuleExpression =
  | { all: RuleExpression[] }              // Logical AND (3-valued Kleene logic)
  | { any: RuleExpression[] }              // Logical OR  (3-valued Kleene logic)
  | AtomicPredicate;

export interface SchemeRuleDocument {
  slug: string;
  name: string;
  localizedNames: { hi: string; mr: string };
  department: string;
  level: "central" | "state";
  state?: string;                          // Present when level === "state"
  version: number;
  lastVerifiedDate: string;                // "2026-12-01"
  benefitSummary: string;                  // e.g. "₹1,500/month DBT pension"
  applicationMode: "online_only" | "hybrid" | "in_person_required";
  officialPortalUrl: string;
  deadline?: {
    type: "rolling" | "fixed";
    date?: string;                         // ISO date if fixed
    label: string;
  };
  tags: string[];                          // e.g. ["pwd", "pension", "severe_80"]
  rules: RuleExpression;                   // Evaluated deterministically
  requiredDocuments: string[];             // References IDs in data/documents.json
  alternativeSchemeSlugs: string[];        // Suggested pivots if INELIGIBLE
}
```

### 4.2 Tri-State (Kleene 3-Valued) Evaluation Logic (`src/lib/engine/evaluator.ts`)

| Operation | Result Rules |
| :--- | :--- |
| **Atomic Predicate** | If `facts[pred.fact] === undefined`, return `UNKNOWN`. Otherwise evaluate `op` → `PASS` or `FAIL`. |
| **`all: [e1, e2, ...]`** | If **any** child is `FAIL` → `FAIL` (even if others are `UNKNOWN`, so hard exclusions immediately disqualify!). Else if **all** children are `PASS` → `PASS`. Else → `UNKNOWN`. |
| **`any: [e1, e2, ...]`** | If **any** child is `PASS` → `PASS`. Else if **all** children are `FAIL` → `FAIL`. Else → `UNKNOWN`. |
| **Final Scheme Verdict** | `PASS` → **`ELIGIBLE`** · `FAIL` → **`INELIGIBLE`** · `UNKNOWN` → **`INSUFFICIENT_INFO`** |

Every evaluation returns a complete **Proof Trace**:
- `passedPredicates[]` (with exact citations)
- `failedPredicates[]` (split into `hardExclusions` vs `fixableGaps`)
- `unknownPredicates[]` (fed directly into the Info-Gain Question Selector)

---

## 5. Document Prerequisite DAG & Timeline Planner (`src/data/documents.json` & `src/lib/engine/planner.ts`)

### 5.1 Master Document Graph Schema
Each document declares its prerequisites, processing lead time, and visit requirement:

```json
{
  "udid_card": {
    "id": "udid_card",
    "name": "UDID Card (Unique Disability ID)",
    "factKey": "has_udid_card",
    "prerequisites": ["aadhaar_card", "disability_assessment"],
    "estimatedDays": 21,
    "mode": "hybrid",
    "modeLabel": "Online form + 1 Hospital Medical Board Visit",
    "portalUrl": "https://www.swavlambancard.gov.in",
    "isStepZero": true
  },
  "aadhaar_bank_seeding": {
    "id": "aadhaar_bank_seeding",
    "name": "Aadhaar–Bank Account DBT Seeding (NPCI Mapper)",
    "factKey": "has_aadhaar_bank_seeded",
    "prerequisites": ["aadhaar_card"],
    "estimatedDays": 5,
    "mode": "online_only",
    "modeLabel": "100% Online (via Bank NetBanking/UIDAI) or Bank Branch",
    "portalUrl": "https://myaadhaar.uidai.gov.in",
    "isStepZero": true
  },
  "income_certificate": {
    "id": "income_certificate",
    "name": "Annual Income Certificate (Tehsildar / Aaple Sarkar)",
    "factKey": "has_income_certificate",
    "prerequisites": ["aadhaar_card", "ration_card"],
    "estimatedDays": 15,
    "mode": "online_only",
    "modeLabel": "100% Online via Aaple Sarkar / CSC",
    "portalUrl": "https://aaplesarkar.mahaonline.gov.in",
    "isStepZero": false
  }
}
```

### 5.2 Planner Algorithm (`buildActionPlan`)
1. **Expand Transitive Prerequisites:** Starting from `scheme.requiredDocuments`, recursively gather all prerequisite document IDs.
2. **Skip Already-Owned Docs:** Mark any document where `facts[doc.factKey] === true` as `completed` (still shown as checked off in the checklist).
3. **Topological Sort (Kahn's Algorithm):** Order pending steps so `isStepZero` prerequisites (`UDID Card`, `Aadhaar–Bank Seeding`) always appear at **Step 0 / Step 1**, followed by dependent certificates, followed by the final **Scheme Application Submission**.
4. **Critical-Path & Deadline-Backward Warning:**
   - Compute longest prerequisite chain (`criticalPathDays`) using DAG longest-path DP.
   - If `scheme.deadline.type === "fixed"`, compute `daysUntilDeadline`.
   - Flag **`DEADLINE_AT_RISK`** if `criticalPathDays > daysUntilDeadline` (e.g., *"Income Certificate takes ~15 days, but deadline is in 10 days — start today!"*) and compute recommended `startByDate` for each step.
5. **Physical Trip Summary:** Count how many steps require `in_person_required` / `hybrid` vs `online_only` so PwD users see upfront: *"4 steps 100% Online · 1 Hospital Visit Needed"*.

---

## 6. Initial Curated Scheme Corpus (`src/data/schemes/`)

We will launch with **10 verified, high-impact Central + Maharashtra schemes** specifically chosen to showcase all core features (40% vs 80% PwD routing, UDID Step-0, hidden exclusions, caregiver flows, alternative pivots, and live WhatsApp launch):

| # | Slug | Scheme Name | Level | Key Rules & Exclusions Showcased |
| :--- | :--- | :--- | :--- | :--- |
| 1 | `udid-card` | **UDID Card (Swavlamban)** | Central | Step-0 foundational ID for any PwD (`has_disability = true`). |
| 2 | `igndps-disability-pension` | **Indira Gandhi National Disability Pension (IGNDPS)** | Central | **Severe disability ≥ 80%** (or multiple ≥ 40%), Age 18–79, BPL. Showcases **80% routing** + pivot to State pension if 40–79%. |
| 3 | `sanjay-gandhi-niradhar` | **Sanjay Gandhi Niradhar Anudan Yojana** | Maharashtra | **Disability ≥ 40%**, Maharashtra resident, income ≤ ₹50,000, not receiving another state pension. |
| 4 | `adip-assistive-devices` | **ADIP Scheme (Aids & Assistive Devices)** | Central | **Disability ≥ 40%**, monthly income ≤ ₹22,500 (100% subsidy) or ≤ ₹30,000 (50% subsidy), **Exclusion: 36-month cooldown period** (`months_since_last_aid_received >= 36`). |
| 5 | `post-matric-pwd-scholarship` | **Pre/Post-Matric Scholarship for Students with Disabilities** | Central | **Disability ≥ 40%**, `occupation = student`, income ≤ ₹2,50,000, **Fixed Deadline** (triggers slow-certificate timeline warning!). |
| 6 | `mh-pwd-bus-pass` | **Maharashtra MSRTC Divyang Free/Concessional Bus Pass** | Maharashtra | **Disability ≥ 40%**, Maharashtra resident, **UDID required**, Caregiver companion concession for ≥ 65%/severe cases. |
| 7 | `nhfdc-divyangjan-loan` | **NHFDC Divyangjan Swavalamban Concessional Loan** | Central | **Disability ≥ 40%**, Age 18+, `self_employed`/`unemployed`, income-independent pivot for PwDs excluded by BPL caps. |
| 8 | `pm-kisan` | **PM-KISAN Samman Nidhi** | Central | `owns_agricultural_land = true`, **Exclusions: `is_income_tax_payer = false`, `has_govt_employee_in_family = false`**, requires `has_aadhaar_bank_seeded = true`. |
| 9 | `majhi-ladki-bahin` | **Mukhyamantri Majhi Ladki Bahin Yojana** | Maharashtra | `gender = female`, Age 21–65, Maharashtra, income ≤ ₹2,50,000, **Exclusions: `owns_four_wheeler = false`, `is_income_tax_payer = false`, `has_govt_employee_in_family = false`**. |
| 10 | `demo-mh-pwd-skill-grant` | **Maharashtra Divyang Digital Skill Grant (Demo Launch)** | Maharashtra | **Kept unpublished initially** (`is_active = false`), then published via `/api/alerts/trigger` during the live demo to trigger an instant **Twilio WhatsApp Alert** to opted-in PwD profiles! |

---

## 7. Adaptive Info-Gain Question Selector (`src/lib/engine/infoGain.ts`)

Instead of asking a fixed 25-field form, after every turn:

1. Collect all schemes currently in `INSUFFICIENT_INFO` state.
2. For each `unknownFact` referenced by those schemes, compute an **Impact Score**:
   ```text
   score(fact) =
     (count of INSUFFICIENT_INFO schemes blocking on this fact) * 3
     + (2 if fact is a high-frequency exclusion like owns_four_wheeler / is_income_tax_payer)
     + (2 if fact unlocks disability routing like disability_percentage)
     + (1 if fact resolves a scheme within 1 missing predicate of ELIGIBLE)
   ```
3. Pick the single highest-scoring `fact` (cap at **1 question per turn**, targeting **2–3 total follow-ups**).
4. Lookup the canonical question & quick-tap chips in `src/data/questions.json` (in the session's `en` / `hi` / `mr` language, adapting phrasing for `caregiverMode`).
5. Dynamically attach the **"Why I'm asking" tag** from the actual impacted scheme names:
   - Example: *"Why I'm asking: Checking your disability percentage (40% vs. 80%) decides between IGNDPS Central Pension, Sanjay Gandhi Niradhar, and ADIP Assistive Devices."*

---

## 8. Neon DB Schema (`src/db/schema.ts` — Drizzle ORM)

We will use **Drizzle ORM** with `@neondatabase/serverless` (fastest cold starts on Next.js serverless routes, full TypeScript type inference, zero Prisma binary overhead).

### Tables Overview

1. **`schemes`**: Versioned official scheme rules (`id`, `slug`, `name`, `localized_names`, `level`, `state`, `version`, `last_verified_date`, `rules_json`, `documents_json`, `metadata_json`, `is_active`, `published_at`).
2. **`sessions`**: Active Co-Pilot conversations (`id`, `language`, `caregiver_mode`, `facts_json`, `provenance_json`, `messages_json`, `evaluation_snapshot_json`, `status`, `created_at`, `updated_at`).
3. **`verified_plans` (HITL + Audit Log)**: Immutable record created only on explicit human approval (`id`, `checklist_token`, `session_id`, `approved_facts_json`, `scheme_versions_json`, `verdicts_trace_json`, `action_plans_json`, `approved_at`).
4. **`alert_subscriptions`**: Opted-in WhatsApp subscribers (`id`, `phone_e164`, `preferred_language`, `caregiver_mode`, `verified_facts_json`, `verified_plan_id`, `consent_given_at`, `is_active`, `opted_out_at`, `updated_at`).
5. **`whatsapp_notifications`**: Idempotent Twilio dispatch & status receipt log (`id`, `subscription_id`, `scheme_id`, `scheme_version`, `status`, `provider`, `provider_message_id`, `matched_proof_json`, `checklist_token`, `message_preview`, `error_message`, `created_at`, `sent_at`, `UNIQUE(subscription_id, scheme_id, scheme_version)`).

---

## 9. External AI & Messaging Integrations

### 9.1 Qwen LLM Fact Extractor (`src/lib/ai/qwen.ts`)
- Uses the standard **`openai` Node SDK** configured with `baseURL: process.env.QWEN_BASE_URL` and `apiKey: process.env.QWEN_API_KEY` (works seamlessly with Alibaba DashScope, OpenRouter `qwen/qwen-2.5-72b-instruct`, Together, Fireworks, or local Ollama).
- **System Prompt Rules:**
  - Role: Strict JSON information extractor for English, Hindi, and Marathi (including Hinglish/code-mixed input).
  - Never invent values; omit any fact not explicitly stated by the user.
  - Convert Indian number units cleanly (`2 lakh` → `200000`, `50 hazar` → `50000`, `अस्सी प्रतिशत` → `80`).
  - Handle Caregiver Mode pronouns (*"my father is 62 with 80% locomotor disability"* → extracts the beneficiary's facts, not the caregiver's).
  - Output strictly validated with `FactExtractionSchema.safeParse()` (Zod) with 1 retry on malformed JSON.
- **No Eligibility Authority:** Even if the user asks *"Am I eligible?"*, Qwen only returns extracted facts; the backend runs `evaluateSchemes()` and passes the deterministic verdict back to the UI.

### 9.2 Sarvam AI Voice Pipeline (`src/lib/ai/sarvam.ts`)
- **STT (`POST /api/voice/stt`):**
  - Accepts `multipart/form-data` audio blob (`webm`/`wav`/`mp3`, max 10 MB) + optional `language_code` (`en-IN` | `hi-IN` | `mr-IN` | `unknown` for auto-detect).
  - Forwards to Sarvam AI Speech-to-Text endpoint (`https://api.sarvam.ai/speech-to-text`, header `api-subscription-key: process.env.SARVAM_API_KEY`, model `saarika:v2.5` or `saaras:v3`).
  - Returns `{ transcript, detectedLanguage }`.
- **TTS (`POST /api/voice/tts`):**
  - Accepts `{ text, language: "en" | "hi" | "mr" }`.
  - Calls Sarvam AI Text-to-Speech endpoint (`https://api.sarvam.ai/text-to-speech`, model `bulbul:v2`, language codes `en-IN` / `hi-IN` / `mr-IN`, natural Indian speaker voice).
  - Returns base64/binary audio (`audio/wav`) for instant browser playback.

### 9.3 Twilio WhatsApp Pipeline (`src/lib/whatsapp/`)
- **Adapter (`provider.ts`):** Switches cleanly between `twilio` (real WhatsApp via `twilio` SDK) and `mock` (Neon DB preview log).
- **Onboarding UI Helper:** Exposes `sandboxJoinUrl = https://wa.me/14155238886?text=${encodeURIComponent(TWILIO_SANDBOX_JOIN_CODE)}` so users can activate the Twilio sandbox in 1 tap.
- **Batch Matcher (`matcher.ts`):**
  1. Queries `alert_subscriptions` where `is_active = true`.
  2. Excludes subscribers who already have a row in `whatsapp_notifications` for `(scheme.id, scheme.version)`.
  3. Runs `evaluateScheme(sub.verifiedFactsJson, scheme.rulesJson)`.
  4. For every `verdict === "ELIGIBLE"`, creates a fresh `verified_plans` snapshot + `checklist_token`, formats the localized `EN`/`HI`/`MR` alert with official rule citations, dispatches via Twilio with `statusCallback`, and logs the Twilio Message SID (`SM...`).
- **Webhooks:**
  - `POST /api/webhooks/whatsapp`: Validates `X-Twilio-Signature` using `twilio.validateRequest()`, parses `From` & `Body`, handles `STOP` / `UNSUBSCRIBE` / `बंद` / `थांबवा` by setting `is_active = false`, and returns TwiML XML.
  - `POST /api/webhooks/whatsapp/status`: Validates `X-Twilio-Signature` and updates `whatsapp_notifications.status` (`sent` | `delivered` | `read` | `failed`) by `MessageSid`.

---

## 10. 5-Persona Automated Evaluation Sandbox (`src/data/personas.json` & `/api/evaluate`)

Runs all 5 realistic personas deterministically against the live Neon DB schemes and returns pass/fail assertions for judges:

| # | Persona | Scenario Tested | Expected Verdicts & Assertions |
| :--- | :--- | :--- | :--- |
| 1 | **Ramesh (80% Severe PwD, BPL, Maharashtra)** | 40% vs 80% routing + missing UDID Step-0 | `ELIGIBLE` for IGNDPS (80%), Sanjay Gandhi Niradhar, MSRTC Bus Pass; Action Plan inserts **Step 0: UDID Card** first; 100% citations present. |
| 2 | **Meena (50% PwD Student, Marathi Voice, Fixed Deadline)** | 40–79% exclusion from IGNDPS + pivot + deadline warning | `INELIGIBLE` for IGNDPS (needs ≥80%), `ELIGIBLE` for Post-Matric PwD Scholarship + Sanjay Gandhi Niradhar; flags **slow Income Certificate deadline warning**. |
| 3 | **Sunita (Caregiver for Mother, Owns 4-Wheeler)** | Hidden fine-print exclusion trap + alternative pivot | `INELIGIBLE` for Majhi Ladki Bahin (fails `owns_four_wheeler = false` with exact clause citation); pivots cleanly to eligible non-asset-excluded schemes. |
| 4 | **Suresh (PwD Applicant, Received ADIP Aid 12 Months Ago)** | Cooldown period exclusion + fixable vs non-fixable gap | `INELIGIBLE` for ADIP (fails 36-month cooldown); `ELIGIBLE` for NHFDC Loan & Bus Pass. |
| 5 | **Prakash (Farmer, Govt Employee in Family, Unseeded Bank)** | Multi-exclusion check + Aadhaar–Bank Seeding Step-0 | `INELIGIBLE` for PM-KISAN (`has_govt_employee_in_family = true` cited); verifies zero false positives and ≤ 3 adaptive questions needed from initial prompt. |

---

## 11. Complete API Contracts Summary

| Endpoint | Method | Request Body / Params | Response Shape |
| :--- | :--- | :--- | :--- |
| `/api/chat/session` | `POST` | `{ language, caregiverMode }` | `{ sessionId, initialPrompt, quickChips }` |
| `/api/chat/turn` | `POST` | `{ sessionId, message?, directFactPatch? }` | `{ extractedFacts, mergedFacts, schemes: SchemeEvaluation[], nextQuestion?, readyForReview }` |
| `/api/voice/stt` | `POST` | `FormData(audio, language)` | `{ transcript, detectedLanguage }` |
| `/api/voice/tts` | `POST` | `{ text, language }` | `audio/wav` binary stream (or base64 JSON) |
| `/api/plan/approve` | `POST` | `{ sessionId, approvedFacts }` | `{ planId, checklistToken, auditTimestamp, actionPlans }` |
| `/api/plan/[token]` | `GET` | Route param `token` | `{ approvedFacts, verdicts, actionPlans, auditLog }` |
| `/api/alerts/subscribe` | `POST` | `{ planId, phoneE164, language, consent: true }` | `{ subscriptionId, welcomeMessageStatus, sandboxJoinUrl }` |
| `/api/alerts/trigger` | `POST` | `{ schemeSlug, adminSecret? }` | `{ schemePublished, subscribersEvaluated, eligibleMatched, notificationsSent[] }` |
| `/api/alerts/logs` | `GET` | `?limit=20` | `{ notifications[] }` |
| `/api/webhooks/whatsapp` | `POST` | Twilio form-urlencoded (`From`, `Body`) | TwiML XML (`<Response><Message>...</Message></Response>`) |
| `/api/webhooks/whatsapp/status` | `POST` | Twilio form-urlencoded (`MessageSid`, `MessageStatus`) | `200 OK` |
| `/api/evaluate` | `GET` | None | `{ passed, total, avgQuestions, citationCoveragePct, results[] }` |

---

## 12. Required Environment Variables (`.env.local`)

```bash
# Neon DB (Serverless PostgreSQL)
DATABASE_URL="postgresql://<user>:<pass>@<neon-host>/<db>?sslmode=require"

# Qwen LLM (OpenAI-compatible endpoint: DashScope / OpenRouter / Together / Ollama)
QWEN_BASE_URL="https://openrouter.ai/api/v1"
QWEN_API_KEY="sk-..."
QWEN_MODEL="qwen/qwen-2.5-72b-instruct"

# Sarvam AI (Voice STT & TTS for EN/HI/MR)
SARVAM_API_KEY="..."

# Twilio WhatsApp Sandbox
WHATSAPP_PROVIDER="twilio"                      # 'twilio' | 'mock'
TWILIO_ACCOUNT_SID="AC..."
TWILIO_AUTH_TOKEN="..."
TWILIO_WHATSAPP_FROM="whatsapp:+14155238886"
TWILIO_SANDBOX_JOIN_CODE="join <your-keyword>"

# App Config
NEXT_PUBLIC_APP_URL="http://localhost:3000"
ADMIN_TRIGGER_SECRET="dev-secret-change-me"
```

---

## 13. Phased Build Order & Verification Plan

### Phase 1: Project Scaffold & Neon DB Setup
1. Initialize Next.js (App Router + TypeScript + Tailwind CSS) and install dependencies:
   - `drizzle-orm`, `@neondatabase/serverless`, `drizzle-kit`
   - `zod`, `openai`, `twilio`, `tsx`
   - Dev/test: `vitest`
2. Implement `src/db/schema.ts`, `src/db/index.ts`, and `drizzle.config.ts`.
3. Push schema to Neon DB (`npx drizzle-kit push`) and verify connection.

### Phase 2: Curated Data Corpus & Pure Deterministic Engine (Test-First)
1. Author `src/lib/types/*` (Zod schemas for facts, rules, citations, documents).
2. Author `src/data/documents.json`, `src/data/questions.json`, `src/data/personas.json`, and all 10 scheme JSON files in `src/data/schemes/`.
3. Implement `evaluator.ts`, `infoGain.ts`, `planner.ts`, and `pivots.ts`.
4. Write `vitest` unit tests verifying:
   - 3-valued Kleene logic (`FAIL` overrides `UNKNOWN` in `all`)
   - 40% vs 80% disability routing
   - Exclusions (4-wheeler, govt job, IT payer, 36-month ADIP cooldown)
   - DAG topological order (UDID & Aadhaar–Bank Seeding placed at Step 0)
   - Deadline-backward warning calculation
5. Implement `src/db/seed.ts` and seed Neon DB with all 10 schemes.

### Phase 3: Qwen NLU & Sarvam AI Voice Routes
1. Implement `src/lib/ai/qwen.ts` + `POST /api/chat/session` + `POST /api/chat/turn`.
2. Implement `src/lib/ai/sarvam.ts` + `POST /api/voice/stt` + `POST /api/voice/tts`.
3. Test English, Hindi, and Marathi text/audio turns end-to-end (confirming Qwen only outputs facts and citations come 100% from the Rule Engine).

### Phase 4: HITL Pre-Flight Gate, Audit Log & `/api/evaluate`
1. Implement `POST /api/plan/approve` and `GET /api/plan/[token]`.
2. Implement `src/lib/evaluate/runner.ts` and `GET /api/evaluate`.
3. Confirm all 5 personas pass 100% of assertions against live Neon DB data.

### Phase 5: Twilio WhatsApp Proactive Alert Pipeline
1. Implement `src/lib/whatsapp/provider.ts`, `twilio.ts`, `templates.ts`, and `matcher.ts`.
2. Implement `/api/alerts/subscribe`, `/api/alerts/trigger`, `/api/alerts/logs`, `/api/webhooks/whatsapp`, and `/api/webhooks/whatsapp/status`.
3. Test live end-to-end:
   - Subscribe a test phone → receive Welcome WhatsApp message.
   - Trigger `demo-mh-pwd-skill-grant` → verify deterministic match → receive localized WhatsApp alert with rule proof & `/plan/<token>` link.
   - Reply `STOP` on WhatsApp → verify `is_active = false` in Neon DB and confirm re-triggering sends zero alerts.
