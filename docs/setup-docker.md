# Team Docker setup (TV6)

### Optional local AI provider

Existing Gemini-only environments work unchanged. For local web blueprint and generation tests set
`AI_PRIMARY_PROVIDER=openai`, `OPENAI_MODEL=gpt-6-luna`, `OPENAI_API_KEY` and optionally
`AI_FALLBACK_PROVIDER=gemini` in the ignored root .env. Leave fallback empty to disable runtime
failover. A missing OpenAI key with Gemini keys present selects Gemini at startup of AI services.
Invalid credentials and billing errors do not trigger failover. PDF extraction and the standalone
blueprint CLI still require Gemini. Never put secrets in frontend variables or logs.

## Proposed per-member local environment

**Policy status: proposed in [PR #56](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/56); team adoption has not been confirmed.**
The requirements below describe the proposal. Document review/merge, policy
acceptance and each member's local verification are separate evidence.

**Every contributor developing or testing the application must install Docker
and Docker Compose on their own computer, clone the repository locally, and run
their own containers.** Use Docker Desktop on Windows/macOS (WSL 2 and Linux
containers on Windows), or Docker Engine + the Compose plugin on Linux. No host
Python, Node or venv is needed for the containerized workflow. The helper uses
Windows PowerShell 5.1+ or PowerShell 7 (`pwsh` on macOS/Linux).

A shared configuration means the same Compose files and dependency versions,
**not** a shared Docker daemon or a server on Dat's computer. `localhost` URLs
always refer to the contributor's own machine. Each checkout has its own ignored
`.env`; never share credentials in the repository. CI success or another
member's running stack is not evidence that your local environment works.
The [standalone static UI walkthrough](ui-walkthrough/README.md) is exempt because
it is not the running app.

The separate online HTTPS/private-beta deployment described in
[Issue #53](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/issues/53)/[PR #51](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/pull/51)
requires its own approved host, operator and security checks. It is not assigned
to Dat's personal machine by default and does not replace local Docker setup.

## Clone the current development branch

For a fresh local checkout (the repository default branch is `dev`):

~~~powershell
git clone https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer.git
cd isomorphic-exam-synthesizer
git switch dev
~~~

For an existing checkout, preserve your uncommitted work before updating:

~~~powershell
git fetch origin
git switch dev
git pull --ff-only
~~~

Create your own task branch from `dev`. Do not develop on somebody else's
feature branch. Resolve local changes/diverged history safely before switching;
never discard work just to run Docker.

## Windows prerequisites and script permissions

1. Install Git and [Docker Desktop](https://docs.docker.com/desktop/setup/install/).
2. Enable the WSL 2 backend and use Linux containers in Docker Desktop.
3. Open Docker Desktop and wait until the engine is running.
4. Reopen PowerShell or your IDE terminal after installation.
5. Run the setup commands below from the repository root.

The helper supports Windows PowerShell 5.1 or PowerShell 7. If Windows reports
that running scripts is disabled, allow scripts only in the current terminal:

~~~powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
~~~

Then rerun the helper. This setting ends when you close that terminal. If your
organization enforces a policy, use the approved terminal/policy instead.

On macOS/Linux, install Docker with Compose and PowerShell 7, then replace
each Windows helper invocation with, for example:

~~~sh
pwsh ./scripts/dev.ps1 setup
pwsh ./scripts/dev.ps1 doctor
pwsh ./scripts/dev.ps1 up
~~~

## First run

Install Docker Desktop on Windows/macOS, or Docker Engine with the Compose plugin
on Linux. Follow the platform prerequisites above and reopen the terminal after installing.
The development configuration requires Compose 2.24.4 or later.
Use your own local checkout from the section above, then run from the repository root:

~~~powershell
.\scripts\dev.ps1 setup
.\scripts\dev.ps1 doctor
.\scripts\dev.ps1 up
~~~

Setup creates the root .env only if absent and validates Compose without printing
secrets. Doctor bounds its engine probe at 20 seconds. Up builds both images, waits
up to 120 seconds for Compose health checks after building, tests HTTP and the API
proxy, then watches source changes. The build itself can take longer.
The first build requires internet and can take minutes.
Ctrl+C stops watching; use down to stop the services.

Default URLs: frontend http://localhost:3000, backend docs http://localhost:8000/docs.
The helper prints the actual addresses if ports change.
On macOS/Linux use pwsh ./scripts/dev.ps1 followed by the same action.

After setup, **each team member** runs `doctor` and `up` on their own machine,
then `smoke` (and tests relevant to their work). Report the exact failing command
and platform if local startup is blocked; do not silently substitute a colleague's
host or CI results for local verification.

## How this avoids environment conflicts

| Concern | Project convention |
| --- | --- |
| Python, Node and OS libraries | Installed inside images; no host Python, Node, npm or venv required |
| Frontend packages | Installed with npm ci from package-lock.json |
| Backend packages | Installed from the generated Python lockfile with hashes |
| Host dependency folders | Excluded from image build/source sync; do not copy node_modules or .venv into containers |
| Local configuration | Root .env belongs to each checkout and is ignored by Git |
| Service names | Use Compose service names inside Docker; use localhost from your browser |
| Multiple running copies | Give each copy a unique Compose project name and host ports |
| Source updates | Compose Watch syncs source; dependency manifest changes rebuild images |

Use the helper for everyday development. Running npm run dev or uvicorn on the
host at the same time can occupy the same ports and bypass the shared environment.
Docker isolates application dependencies; host ports and external cloud resources
still need coordination.

## Daily development and updating code

Start a work session:

~~~powershell
.\scripts\dev.ps1 up
~~~

Keep that terminal open for Watch. Edit source files on your machine with your
usual editor; Vite and Uvicorn reload supported source changes. Do not edit files
inside a container: those changes can disappear when it is recreated.

To run without Watch:

~~~powershell
.\scripts\dev.ps1 up -NoWatch
~~~

With NoWatch, later source edits are not synchronized. Run up again to rebuild
the checkout. To apply a Git branch switch, stop Watch with Ctrl+C, run down,
switch/update your branch, and run up again. This prevents stale files left by
the previous branch from remaining in a running container.

After changing .env, run up again. Setup never replaces an existing .env;
compare it with .env.example when pulling changes and add new settings manually.

When finished, press Ctrl+C to stop Watch and then run:

~~~powershell
.\scripts\dev.ps1 down
~~~

Ctrl+C alone leaves the application containers running.

## Multiple checkouts and occupied ports

The default frontend/backend ports are 3000/8000. For a second running checkout,
edit its root .env before starting it:

~~~dotenv
COMPOSE_PROJECT_NAME=exam-tam-feature
FRONTEND_PORT=3001
BACKEND_PORT=8001
CORS_ORIGINS=http://localhost:3001,http://127.0.0.1:3001
~~~

Use a lowercase project name with letters, digits and hyphens, starting with a
letter or digit. Each simultaneously running checkout must have a different
project name AND different host ports. Another person's separate computer can
use the same defaults.

If this checkout is already running, run down BEFORE changing the project name
or ports so the helper can find the original containers. Then run up and use
http://localhost:3001 and http://localhost:8001/docs for this example.

Changing host ports does not change the internal service ports. Keep the Vite
proxy destination http://backend:8000. For real OAuth, also register the selected
browser URL/callback in your provider's allowed URLs.

Shell environment variables can override Compose interpolation values in .env.
If a port or project name does not match your file, check whether the current
terminal inherited FRONTEND_PORT, BACKEND_PORT or COMPOSE_PROJECT_NAME. Correct
the relevant terminal variable or open a terminal without that override.

## Optional checks and reporting a problem

Routine startup already checks container health, frontend HTTP and the API proxy.
To repeat those checks on a running development stack:

~~~powershell
.\scripts\dev.ps1 smoke
~~~

To run the automated checks inside containers:

~~~powershell
.\scripts\dev.ps1 test
~~~

Test runs backend `python -m pytest tests -q` (the full backend tests directory,
including unit/integration/security tests selected by pytest), then the SymPy
LaTeX parser check and frontend `npm run test`, `npm run lint`, `npm run build`.
These commands run in sequence and stop on the first failure. Tests with unmet
prerequisites can skip; report the actual passed/failed/skipped counts. In particular,
opt-in database tests need their documented isolated database and explicit opt-in;
the helper does not provision one. Empty cloud keys do not verify live services,
OAuth, storage or production acceptance. Never point destructive tests at a shared
or production database.

For a failure, collect the relevant error and recent service logs:

~~~powershell
.\scripts\dev.ps1 logs
docker version
docker compose version
git rev-parse --short HEAD
~~~

Include your OS, commit, failing command and relevant error when opening a GitHub
issue. Remove secrets from logs. Do not upload .env or expanded Compose config.

### Common fixes

| Symptom | Next step |
| --- | --- |
| Docker command missing | Reopen the terminal after installing Desktop; run doctor |
| Engine unavailable or Windows container mode | Open Desktop, wait for startup, select Linux containers and rerun doctor |
| Unsupported !override / Compose schema | Update Docker Compose to at least 2.24.4 |
| Address already in use | Stop the conflicting application or configure distinct host ports as described above |
| Source changes do not appear | Keep Watch open; after NoWatch or a branch switch, rerun up |
| New environment value has no effect | Check terminal overrides and rerun up to recreate/rebuild services |
| Login or AI generation fails with blank keys | Configure the corresponding cloud credentials; startup/mock checks do not provide cloud access |
| Image download fails | Check network/proxy access in Docker Desktop and retry up; keep committed image pins |
| Dependency missing after an update | Update the manifest and lockfile together, then rebuild; do not install ad hoc inside a running container |

For a fresh project restart, use down followed by up. Do not use a global Docker
prune, factory reset or delete unrelated containers to fix this project's setup.


## Daily commands

| Action after .\scripts\dev.ps1 | Behavior |
| --- | --- |
| setup | Find Docker/Compose (>= 2.24.4), create .env only if missing, validate config --quiet |
| doctor | Validate config and Linux Engine; engine probe has a 20-second timeout |
| up | Build/start, wait up to 120 seconds for health, HTTP/proxy checks, then Watch |
| up -NoWatch | Same startup checks, then return with containers running; later source edits are not synced |
| test | Backend pytest tests -q, SymPy parser, frontend tests/lint/build; report skips and limits above |
| smoke | Check running backend, browser entry page and frontend API proxy |
| logs | Last 100 log lines for both services |
| down | Compose down --remove-orphans for this project; no volume deletion |

Without the helper:

~~~sh
docker compose -f docker-compose.yml -f docker-compose.dev.yml up --build --watch
docker compose -f docker-compose.yml -f docker-compose.dev.yml run --build --rm --no-deps backend python -m pytest tests -q
docker compose -f docker-compose.yml -f docker-compose.dev.yml down
~~~

For the static Nginx build, use docker compose up --build --detach --wait.

Stop dev before switching: both configurations use the same project and ports.
The static stack is for build verification/demo, not a complete production deployment:
TLS and production secret management are not configured.

## Configuration

The root .env supplies both configurations. Empty cloud credentials allow the
health checks and tests that use mocks. This does not verify real Google
login, persistence or Gemini generation.

- Backend only: GEMINI_API_KEY, GEMINI_MODEL, SUPABASE_URL, SUPABASE_ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY.
- Public browser configuration: VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY,
  aligned with TV1's auth PR.
- Optional backend setting: add `OPENAI_API_KEY=` to the root `.env` and fill
  in the value locally. Run Compose up again to apply it. This setting does
  not enable OpenAI requests or change Gemini generation.
- Never place OpenAI, Gemini or service-role keys in VITE_* variables or commit real env files.
- Browser requests use relative /api/... URLs. Vite proxies to backend:8000 inside
  Docker; API_PROXY_TARGET affects only the Vite server. Host Vite defaults to
  localhost:8000. Nginx proxies the same prefix.
- OAuth callbacks must use the browser-visible host/port. Confirm callbacks and CORS
  with TV1/TV3/TV4 when enabling real authentication.

Both Compose modes and host `npm run dev` builds use the root `.env` defaults
for integrated Exam Mirror features. By default in `.env.example`, `docker-compose*.yml`,
`frontend/Dockerfile`, and `backend/app/core/config.py`, the integrated EXT features are
enabled (`true`), except `VITE_EXT03_ANSWER_KEY_API_ENABLED=false`. Ensure DB migrations
(`030`–`037`, including `033`–`037`) and the Private Export Storage bucket
(`exam-export-bundles`) are ready on Supabase before running or deploying against a live
environment. If updating an existing `.env`, keep its credentials and copy the needed
settings from `.env.example` by hand:

| Setting | Effect |
| --- | --- |
| `LAZY_GENERATION_ENABLED` | Enables lazy generation window and concurrent early review (needs migrations `033`, `034`) |
| `EXT04_REHEARSAL_ENABLED` | Enables EXT-04 Bank, Finalize, and workspace read models in backend (needs migrations `030`, `031`, `036` and `037` for the consolidated Dashboard) |
| `PRIVATE_EXPORT_ENABLED` | Enables Private Export (`VITE_PRIVATE_EXPORT_ENABLED` in frontend) |
| `EXT03_CONFIGURED_EXPORT_ENABLED` | Enables configured G5 export with Private Export (needs migration `035`; `VITE_EXT03_CONFIGURED_EXPORT_ENABLED` in frontend) |
| `EXT03_OMR_EXPORT_ENABLED` | Enables OMR sheet export when Private Export and configured export are enabled (`VITE_EXT03_OMR_EXPORT_ENABLED` in frontend) |
| `VITE_EXT04_FINALIZE_ENABLED` / `VITE_EXT04_BANK_ENABLED` | Enables EXT-04 Finalize and Bank routes in frontend (falls back to `EXT04_REHEARSAL_ENABLED` in Compose) |
| `VITE_PDF_GRADING_PILOT` | Enables the standalone PDF/OMR browser grading workspace (`/grading`) |
| `VITE_EXT03_ANSWER_KEY_API_ENABLED` | Remains `false` until backend `GET /api/sessions/{session_id}/answer-key` is implemented |

Check for shell overrides before rebuilding. `./scripts/dev.ps1 test` explicitly passes
`=false` overrides for isolated backend container unit tests where required.

Private Export also requires the approved private bucket and Supabase credentials.
Add `PRIVATE_EXPORT_RPC_TIMEOUT_SECONDS=30` and
`PRIVATE_EXPORT_STORAGE_TIMEOUT_SECONDS=120` to an existing `.env` when enabling it.
These are suggested, unbenchmarked per-operation budgets. The accepted integer
ranges are 1–120 seconds for RPC and 1–300 seconds for Storage. A healthy
`/health` response can coexist with `ERR_EXPORT_UNAVAILABLE` on export requests
when Private Export configuration is incomplete.

Run up again after changing .env. Restart alone does not apply new environment values.
Use `./scripts/dev.ps1 up` for development or
`docker compose up --build --detach --wait` for the static build.
Do not paste docker compose config output: it expands secrets. Use config --quiet.

## Source and dependency changes

The up command builds the current source before starting Watch; it does not rely
on newer initial_sync schema support. Compose Watch then syncs edits while running.
Dependencies remain in images. Windows node_modules
and .venv are excluded. Vite/Uvicorn reload source edits; manifests trigger rebuilds.
Tests use run --build to include the current checkout without requiring a watcher.

- Frontend uses npm ci with the existing package-lock.json.
- backend/requirements.txt declares dependencies; backend/requirements.lock records
  the complete Python 3.11 Linux resolution and hashes.
- Change requirements and regenerate the lock together. From the repository root:

~~~powershell
docker run --rm --mount "type=bind,source=$PWD/backend,target=/work" -w /work python:3.11-slim-bookworm@sha256:0a310eeecf4e1f5a0743f9a6520c90c88d089c903ca5fd283f501e3a805f5f89 sh -c "python -m pip install pip-tools==7.5.2 && python -m piptools compile -q --generate-hashes --resolver=backtracking --strip-extras --output-file requirements.lock requirements.txt"
~~~

Then rebuild and test. Do not edit generated versions/hashes manually.
Base images are pinned by multi-platform digest; update deliberately with a tested PR.
System packages and Typst still require network access: this is not an offline or
bit-for-bit reproducible OS build. Typst selects amd64/arm64 archives; ARM execution
requires separate verification.

## Troubleshooting

- Engine unavailable: open Desktop, use Linux containers, then run doctor.
- CLI/credential helper missing after installation: reopen the terminal/IDE.
  The helper also checks Docker's standard Windows installation locations.
- Port busy: change FRONTEND_PORT/BACKEND_PORT in .env, update CORS/OAuth callback
  if the frontend port changes, and run up again.
- Two checkouts: choose different COMPOSE_PROJECT_NAME values AND different ports.
  There are no fixed shared container/network names.
- Code does not update: keep the watcher open and check ignored paths.
  NoWatch starts containers but does not sync later edits; run up to rebuild.
- Missing dependency: regenerate its lockfile, then run up.
- Test runs in Docker; some suites need additional opt-in prerequisites or skip.
  Smoke needs an already running stack.
- Shell/Compose/PowerShell/lock files use LF through .gitattributes.

## Verification and handoff

Docker environment CI builds/tests the dev stack on a clean Ubuntu runner and
checks the static Nginx build and SPA deep links. It saves scoped logs on failure,
always cleans up containers, uses no real cloud keys and publishes no images.

Review responsibilities: TV1 covers frontend startup and public configuration;
TV3 covers backend startup, environment and dependencies; TV4 covers CI changes.
Use the daily commands above to run the application and the optional checks when
needed. This guide is the shared reference for team setup.

## Official Docker references

- [Compose Watch](https://docs.docker.com/compose/how-tos/file-watch/)
- [Compose project names](https://docs.docker.com/compose/how-tos/project-name/)
- [Compose variable interpolation and precedence](https://docs.docker.com/compose/how-tos/environment-variables/variable-interpolation/)
