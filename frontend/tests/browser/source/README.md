# Native S03 and S02->S03 fixture

Private local fixture for the product App, Auth gate, Library (`S02`), direct draft creation (no popup), `S02 -> S03` 7-second 93-pose paper motion, and `S03` Source Ingestion UI (`PATCH /sessions/:id`, upload/text ingest). This entry is separate from `frontend/index.html`, Vite's product config, and the production build.

From `frontend/`:

```bash
node tests/browser/source/server.mjs
```

Open `http://127.0.0.1:3017/dashboard` (or `http://127.0.0.1:3017/session/fixture-1/stage1` for direct static arrival).

- Clicking a `draft` session card or `+ Tạo bộ đề` triggers the 93-pose `S02 -> S03` paper transition on pointer input.
- In-memory state supports `GET /sessions`, `GET /sessions/:id`, `POST /sessions`, `PATCH /sessions/:id`, `POST /sessions/:id/ingest-file`, and `POST /sessions/:id/ingest-text` for isolated visual QA without a real backend.
