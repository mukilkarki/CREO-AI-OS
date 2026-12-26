# CREO AI OS

**One Human. Multiple AI Agents. One Intelligent Ecosystem.**

CREO AI OS is a unified Personal + Business AI Operating System powered by collaborative specialized AI agents, bounded orchestration, persistent universal memory, and human-in-the-loop approvals.

## Architecture (Modular Monolith)

Built for the live runtime environment using:
- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4 (`Space Grotesk`, `Inter`, `JetBrains Mono`)
- **Backend API**: Express (`server.ts`) with Zod request validation and SSE streaming
- **Authentication**: Google Sign-In via Firebase Auth with cryptographic server-side ID token verification (`firebase-admin`)
- **Database**: PostgreSQL (Cloud SQL) with Drizzle ORM (`src/db/schema.ts`) — 13 normalized tables with foreign keys, indexes, and strict per-user `owner_id` isolation
- **AI Providers**: Replaceable provider abstraction (`src/server/providers/`):
  - Default free-tier safe route: `gemini-helium` & `gemini-3.5-flash-lite` via `@google/genai` Interactions API (server-side only)
  - Optional OpenRouter adapter (`OPENROUTER_API_KEY`) — never silently falls back to paid models
- **Orchestration Engine**: Bounded sequential & parallel execution (`MAX_DEPTH = 2`, `MAX_AGENTS_PER_TURN = 3`) with run tracing (`agent_runs`), token budgets (`usage_events`), and explicit approval gating (`approvals`)

## Database Tables

`profiles`, `workspaces`, `agents`, `conversations`, `messages`, `agent_runs`, `tasks`, `memories`, `documents`, `integrations`, `approvals`, `usage_events`, `automations`

## 7 Built-in Specialized Agents

1. **CREO Core** — Orchestrator & Chief of Staff
2. **Atlas** — Strategy & Operations Planner
3. **Nova** — Research & Knowledge Analyst
4. **Kora** — Communications & Executive Writer
5. **Chrono** — Time & Calendar Coordinator
6. **Forge** — Engineering & Systems Architect
7. **Pulse** — Metrics, Risk & Decision Auditor

## Environment Variables

See `.env.example`:
- `GEMINI_API_KEY` — Required server-side Gemini API key
- `OPENROUTER_API_KEY` — Optional server-side OpenRouter key
- `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` — Runtime PostgreSQL connection parameters
- `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD` — Schema migration credentials (dev only)

## Integrations (Gmail & Google Calendar)

The backend exposes real REST proxy routes (`/api/integrations/gmail/*` and `/api/integrations/calendar/*`) that require a caller-supplied Google Workspace OAuth access token (`X-Workspace-Token`) held strictly in memory (never stored in the database or `localStorage`). Sending emails and creating calendar events additionally require an `approved` record in the `approvals` table. No mock emails or calendar events are fabricated.

## Local Development & Testing

```bash
npm install
npm run lint
npm test
npm run build
npm run dev
```

## Security Safeguards

- Server-side secrets only (`GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `SQL_*`)
- Cryptographic Firebase ID token verification on every protected `/api/*` endpoint
- Per-user ownership scoping (`owner_id`) on every query and mutation
- Parameterized Drizzle ORM queries (no raw string concatenation)
- Explicit human approval required before consequential external actions execute
- XSS-safe React Markdown renderer (`src/components/MarkdownText.tsx`, no `dangerouslySetInnerHTML`)
