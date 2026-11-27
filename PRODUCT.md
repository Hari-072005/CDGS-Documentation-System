# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary (Inferred):** Software engineers, tech leads, and development teams managing GitHub repositories who need automated, continuous architectural and API documentation that stays up-to-date with code changes.
- **Secondary (Inferred):** Engineering directors and compliance/governance stakeholders who need formal, verifiable exportable documentation snapshots (PDF and Word reports) for system audits and onboarding.

## Product Purpose

CDGS (Continuous Documentation Generation System) automates the generation, visualization, and maintenance of comprehensive software architecture and technical documentation directly from GitHub repository codebases. It eliminates the overhead of manual documentation upkeep and prevents architectural documentation drift. Success is defined by producing complete, verified documentation with grounded Mermaid diagrams that match current code reality on every pipeline run.

## Positioning

Grounded Repository Intelligence: Unlike generic LLM documentation tools that hallucinate code architecture, CDGS pairs multi-language static code analysis (Tree-sitter AST parsing) with verified architecture diagram generation (Mermaid.js) and structured AI synthesis. Every diagram, endpoint reference, and schema model is backed by verifiable repository evidence.

## Operating Context

- **Workflow:** Developers connect repositories via GitHub OAuth, trigger pipeline runs (manually or via commit webhooks), select relevant architecture diagram types (System Architecture, Sequence, ER, Component, Deployment, Activity, Class), review versioned documentation in-app, and export formal documentation reports.
- **Environment:** Multi-tier distributed web application running React 18 / Vite on the frontend, Express.js REST API on the backend, asynchronous BullMQ workers backed by Redis, Supabase PostgreSQL database, and Puppeteer headless rendering for PDF compilation.
- **Deliverables:** In-browser interactive documentation viewer with live SVG diagram rendering, downloadable A4 PDF documentation reports, and downloadable formatted Microsoft Word (.docx) snapshots.

## Capabilities and Constraints

- **Confirmed Capabilities:**
  - GitHub repository import, directory tree exploration, and commit history inspection.
  - Multi-language AST parsing (TypeScript, JavaScript, Python, Java) via Tree-sitter.
  - Diagram Selection & Pipeline Setup modal supporting 7 verified diagram types.
  - Dynamic documentation generation (`docs/overview.md`, `docs/architecture.md`, `docs/database.md`, `docs/api.md`, `docs/modules.md`, `docs/components.md`, `docs/deployment.md`, `docs/quality.md`).
  - Documentation versioning, change-impact analysis, and quality gate scoring.
  - Client-side and server-side vector Mermaid SVG rendering for high-resolution A4 PDF and DOCX exports.
- **Confirmed Technical Constraints:**
  - Document types persisted in database must comply with Supabase `documents_doc_type_check` constraints with appropriate normalization.
  - PDF generation uses Puppeteer headless Chromium and requires synchronous Mermaid SVG rendering prior to page print.
  - Asynchronous background jobs rely on Redis connection and BullMQ queue workers.

## Brand Commitments

- **Product Name:** CDGS (Continuous Documentation Generation System / Code Documentation Generation System).
- **Visual Identity (Incumbent):** Modern dark developer cockpit aesthetic featuring deep slate surfaces (`bg-surface`, `slate-900`), translucent glassmorphism containers (`glass-card`), indigo/violet brand highlights (`from-brand-500 to-violet-600`), and monospace code accents.

## Evidence on Hand

- Complete working full-stack codebase in `frontend/` and `backend/`.
- Core database schema and migration definitions in `db/schema.sql` and `db/migrations/`.
- End-to-end verified documentation pipeline and PDF generator (`backend/src/docgen/pdf.service.ts`).
- Verified PDF documentation export containing 8 fully rendered SVG diagrams (`scratch/cdgs_e2e_verified.pdf`).
- Developer onboarding documentation (`README.md`, `TEAM_SETUP_GUIDE.md`).

## Product Principles

1. **Repository-Grounded Truth:** Never generate speculative or hallucinated architectural diagrams; every component, sequence flow, and database entity must link directly to codebase evidence.
2. **Continuous & Traceable Synchronization:** Every documentation build is pinned to a commit SHA, version number, and pipeline run with change-impact analysis.
3. **Dual-Audience Usability:** Provide an agile, searchable in-browser reader for developers and a polished, formal A4 PDF report with table of contents and vector diagrams for technical leadership and auditors.
4. **Resilient Pipeline Execution:** Pipelines must handle partial failures gracefully, falling back to static analysis models or schema fallbacks rather than crashing documentation builds.
