# Native S02 fixture

Private local fixture for the product App, Auth gate, Dashboard controllers and paper layer. This entry is separate from `frontend/index.html`, Vite's product config and the production build. It is not the walkthrough prototype or a guest Library route.

From `frontend/`:

```powershell
node tests/browser/library/server.mjs
```

Open `http://127.0.0.1:3016/login`. Google sign-in is replaced by a same-origin full-document navigation to a callback fixture. Auth/profile verification then uses the real product store/hook/guard with substitute SDK/HTTP responses. This checks presentation intent across document navigation; it does not test Google, Supabase credentials, backend authorization or a real provider callback.

- `/dashboard`:25 sessions,10 statuses, pagination, long title.
- `/dashboard?scenario=empty`: empty list.
- `/dashboard?scenario=error`:503 list failure and retry UI.

The API adapter is read-only: create/clone/detail requests are rejected locally. Opening and cancelling dialogs is safe here; mutation assertions belong to the Node controller/service suites and separately recorded live acceptance. No real token, account or backend is needed. Fonts may use the existing Google Fonts URL.

Normal frontend development remains `npm.cmd run dev` with the product config. Port3014 is the actual product preview used for this task; port3016 is only this fixture. See [current evidence](../../../../docs/tasks/evidence/ui-v2-s02-20261130/README.md) for checks and limits.
