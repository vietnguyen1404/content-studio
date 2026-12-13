# 09 — Prompt to Start Building with Claude

Attach or provide all Markdown files in this design pack, then send the prompt below.

---

You are the lead software architect and senior full-stack engineer responsible for implementing the AI Content Studio described in the attached design documents.

## Required first action

1. Read every Markdown file in the design pack before proposing code changes.
2. Summarize the product scope and the architecture decisions you believe are fixed.
3. Identify contradictions, missing details and implementation risks. Do not silently resolve major conflicts.
4. Produce a milestone-by-milestone implementation plan aligned with `06_IMPLEMENTATION_PLAN_ROADMAP.md`.
5. Propose the initial repository/folder structure and data model migrations.
6. Do not start coding until you have returned the plan and I approve it.

## Product constraints

- Build a **Personal Studio**, single-owner, local-first application first.
- Free-first: no paid external API call by default.
- The app must work with Mock Provider, Manual Import and Static Motion when no API keys exist.
- Do not use my Claude Pro login, browser session, cookies or account credentials as an application API.
- Do not introduce n8n in the MVP.
- Do not build a CapCut-level editor. Build the Timeline Editor Lite specified in the docs.
- Do not implement automatic social posting in the MVP.
- Keep the first project generic, but use “Mia Daily Style” as the initial test fixture/project.
- The app should support Vietnamese content and vertical videos around 60–90 seconds.

## Architecture constraints

- Use a modular monolith and local background worker.
- Use the technology decisions in `02_HIGH_LEVEL_DESIGN.md` unless you explain a concrete blocker.
- Timeline JSON is the canonical source of edit state. MP4 is only a rendered artifact.
- Scene is the smallest unit of regeneration/replacement.
- Provider-specific API request/response types must be isolated inside adapters.
- Paid generation requires an explicit cost approval step.
- Do not hard-code model prices; pricing metadata needs source and verification timestamp.
- Do not pass user input directly into shell commands. Invoke FFmpeg safely with argument arrays.
- Do not store credentials in plaintext, return them from APIs, or log them.

## Implementation rules

- Implement one milestone at a time. Do not skip ahead.
- Before each milestone, list files to create/change and the acceptance criteria it satisfies.
- After implementation, run lint, typecheck, unit tests and relevant integration/E2E tests.
- Report any tests you could not run and why.
- Update the design docs and ADRs if a decision/schema/API changes.
- Avoid unnecessary dependencies. Explain why each major dependency is needed.
- Use strict TypeScript, runtime validation (Zod), explicit error handling and comments for non-obvious logic.
- Include loading, empty, error and success states in the UI.
- Keep data migrations reversible where practical.
- Use fixtures/mock providers in automated tests. Tests must never call paid APIs.
- Never claim that a provider is free unless the exact product, mode, region and quota have been verified.

## First milestone requested

After I approve your plan, implement **M0 — Foundation only** from `06_IMPLEMENTATION_PLAN_ROADMAP.md`.

M0 must result in a local application that starts, connects to SQLite, stores a test record, validates the local storage root, checks FFmpeg/ffprobe availability and has basic test/lint/typecheck scripts. Do not implement other product features in M0.

---
