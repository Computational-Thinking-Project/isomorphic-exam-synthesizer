# Automatic duplicate exam management names

- Source: owner-supplied implementation plan, 2026-12-09.
- Mode: author; workflow v0.1 proposed / INPUT-20261109.
- Base: origin/dev `982996bea73225e7727c1ff9e1785ac835598d56`.
- Branch: `feat/auto-number-exam-names`.
- Scope: EXT04 management names only. No historical backfill, new schema objects other than an internal function, API, flags, indexes, or printed-title changes.

## Implementation and contract

1. Apply forward-only migration `040_exam_display_name_allocation.sql` after 039 and the EXT04 cutover. Existing migrations remain unchanged.
2. `_ext04_allocate_display_name(owner, name, excluded_session, excluded_bank)` normalizes NFC, trims, compares case-insensitively within the owner, and searches draft effective names plus bank display names. Historical drafts without an exam_bank_drafts row also reserve their title. Approved rounds reserve their bank name rather than their printed title.
3. Keep an available requested name; on collision strip trailing numeric suffixes and select the first free suffix starting at 2. Truncate the base as needed to stay within 255 PostgreSQL characters. Exclude the edited record and preserve an unchanged current name, including historical duplicates.
4. All five participating RPCs acquire the owner advisory transaction lock before any receipt/source/session/bank row locks. Reuse orders owner lock before its existing receipt-key advisory lock, checks receipt replay before allocation, and retains its bank append target. Approve transfers the name without allocating again. Existing function ACLs and ownership survive CREATE OR REPLACE; the new helper grants no client execution.
5. Create and clone write new_display_name separately from exam_sessions.title. Draft patch allocates only when new_display_name is present (NULL uses the effective patched/current title). Bank patch allocates only for display_name. Metadata and tag edits do not allocate.
6. Dashboard creation/clone already navigate using session IDs and reread lists; rename already refreshes from the backend. The editor now invalidates its local submitted name after authoritative reconciliation, even if allocation returns the original displayed name. No duplicate-name lookup request or UI redesign.

## Validation and handoff

- Real PostgreSQL tests: `PYTHONPATH=backend RUN_POSTGRES_MIGRATION_TESTS=1 python -m unittest discover -s backend/tests/migrations -p test_exam_name_allocation_pg.py -v` (PowerShell uses `$env:` assignments).
- Covers sequential/parallel create, owner boundaries, old-name collision, clone, rename/reset/no-op, deletion gaps, 255 characters, NFC, mixed create/rename, bank rename, reuse replay, migration replay and private helper ACL.
- Runs existing Finalize regression cases against 040 as well as an allocated-name approval/snapshot-title assertion. This checks the stored print title; no PDF renderer/browser end-to-end run was performed.
- Frontend: DraftNameEditor and DashboardRoutePagination Node tests; npm lint/build. Backend: Ruff on app/scripts and the new test. `git diff --check`.
- Independent native reviewer found stale rename input after allocated-name reconciliation. Fixed with an account-scoped reconciliation version and tests for changed and unchanged allocated results.
- No hosted migration, deployment, push, GitHub approval or merge performed. A team member's GitHub approval and applicable CI remain merge gates.
