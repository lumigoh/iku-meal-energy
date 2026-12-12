# Docs phase

This project is still being specified. /bootstrap-repo replaces this file once the plan is approved.

- Docs only: write no code, create no remote repo, push nothing.
- Every decision or artifact the next session needs goes in a file under `docs/`. Nothing important lives only in chat.
- Fixed names: `docs/BRIEF.md`, `docs/adr/NNNN-title.md`, `docs/GLOSSARY.md`, `docs/mockup.md` (UI sketches, ASCII is fine), `docs/PLAN.md`, `docs/ACCEPTANCE.md`.
- Don't use plan mode to write docs: it saves outside the repo. Write straight to `docs/`.
- Reference code (`../*-ref`) is read-only.
- End each phase with a local commit (`git add docs && git commit`) and stop.
- Order: /kickoff → /grill-with-docs → /write-plan (fresh session) → /review-plan (fresh session) → /bootstrap-repo.
