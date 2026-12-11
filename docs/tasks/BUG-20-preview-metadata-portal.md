# BUG-20 — S07 metadata modal stacking

- Author; workflow v0.1 proposed, M2/M3; user-assigned BUG-20.
- Base: dev@5f1222d2; branch fix/bug-20-preview-metadata-portal; new Draft PR to dev.
- Scope: render the entire existing metadata backdrop/dialog with React createPortal into document.body. Preserve form/save/validation, focus trap, Escape and restoration. No MathRenderer/LaTeX or z-index changes.
- Files: Stage3PreviewMetadataCard.jsx and metadata/preview regression tests.
- Verification: portal host ownership; open/cancel/save/errors/busy/Escape/focus; frontend full tests/lint/build; browser screenshots of student/teacher pages at different scroll positions and viewport sizes.
- Baseline: dialog is inside sticky .s07-folio stacking context. outputs/ is pre-existing and preserved.
- Status: plan only; implementation/tests/browser pending. No merge/deploy authorized.
