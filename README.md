# ohlhof_software_gantry_web

**Multi-Voice Command Room & Live Operations UI for [Gantry](https://github.com/Ohlhof-Software-ApS/ohlhof_software_gantry)** — built with **TypeScript, React 19, Vite, Tailwind CSS, and Vitest (285 automated tests)**.

Gantry runs bounded, contract-driven AI coding loops (`*.run.yaml`) across multi-repo workspaces. Whenever a run hits a decision it is not allowed to make silently (contract changes, manifest edits, security rules, cost fuses, unmeasured external behavior), it escalates to a human operator instead of guessing. **`gantry_web`** is the real-time web interface where that human-in-the-loop supervision happens.

---

## Key Capabilities

- **Multi-Voice Chat & Sparring Rooms (`ChatPanel`, `VoiceSelector`, `RoomSwitcher`, `TurnView`):** Converse across specialized agent voices in the same workspace room, attach images/context in the `Composer`, and inspect full turn metadata (`AnswerMeta`, `ProvenanceBadge`, `ReferenceViewer`).
- **Human-in-the-Loop Escalation Inbox (`InboxPanel`, `EscalationCard`, `ActionQueue`):** Review blocked run decisions with structured options (`proceed`, `abort`, constraint annotations) and answer directly so runs resume with audit-logged constraints.
- **Manual Task Enforcement (`ManualTaskList`):** Tracks protected manifest edits (`pubspec.yaml`, `package.json`, CI configs) that Gantry intentionally refuses to touch automatically.
- **Live Run Status & Spend Telemetry (`StatusBoard`, `SpendPanel`):** Real-time view of active runs, work-package progress, per-model token/cost breakdown across frontier and open-weight providers (e.g. Claude, DeepSeek, Kimi, Qwen via Lyceum), and full-text `SearchPanel`.
- **Resilient Client State (`src/lib/*`):** Pure, unit-tested state modules covering draft persistence (`draftPersist`, `draftCommit`), polling & status joins (`usePolling`, `statusJoin`), provenance grouping, spend aggregation, and error banners.

---

## Tech Stack & Test Coverage

- **Language & UI:** TypeScript (~6.0), React 19, Tailwind CSS v4, Lucide icons, `react-markdown` + `remark-gfm`
- **Build & Lint:** Vite 8, `tsc -b`, `oxlint`
- **Tests:** **285 unit tests across 23 test files** in `src/lib/*.test.ts` (Vitest)
- **Self-Hosted History:** Multiple UI polish work packages in this repository were implemented by Gantry itself (`gantry(...)` commits in git history) under review and test gates.

---

## Local Development

```bash
npm install
npm run dev        # Vite dev server (proxies API requests to local `gantry serve`)
npm test           # Run Vitest unit suite
npm run build      # TypeScript check + production Vite bundle
npm run lint       # Oxlint static analysis
```

---

## Part of the Gantry Architecture

| Repository | Stack | Role |
| --- | --- | --- |
| **`ohlhof_software_gantry`** | Dart (887 tests) | Contract-driven AI build engine, CLI, JSON Schemas & `gantry serve` |
| **`ohlhof_software_gantry_web`** *(this repo)* | TypeScript / React 19 (285 tests) | Multi-Voice Command Room, Escalation Inbox & Spend UI |
| **`ohlhof_software_ai_core`** | Pure Dart (110 tests) | Shared multi-provider LLM client, schema compiler & safety guards |

MIT License · Frank Ole Ohlhof / Ohlhof Software ApS
