# Production deployment architecture

**Evidence snapshot: 2026-12-10.** This page records production observations supplied with the deployment audit task. They were reported as direct Azure metadata and Chrome DevTools observations on that date; this checkout has not independently re-queried the cloud. Treat live state as time-sensitive and re-check before deployment.

## Reported production topology

```text
Browser
  ├─ React + Vite frontend → Azure Static Web Apps `exam-frontend`
  ├─ REST and SSE → Azure Container Apps `exam-backend-kr`
  ├─ Auth, PostgreSQL, Storage → Supabase (runtime status not independently verified)
  └─ AI requests → Google Gemini API (runtime status not independently verified)

Source: GitHub | Container image: GHCR
```

The reported production backend is **Azure Container Apps**, not Google Cloud Run. Earlier Cloud Run descriptions were not supported by runtime evidence. Do not infer why or by whom infrastructure changed.

## Resources reported as verified

| Component | Reported resource and location | Reported endpoint/state |
|---|---|---|
| Frontend | Azure Static Web App `exam-frontend`; resource group `rg-isomorphic-exam`; East Asia; environment `default` | `https://mango-dune-0f2505600.3.azurestaticapps.net`; environment `Ready` |
| Backend | Azure Container App `exam-backend-kr`; resource group `rg-isomorphic-exam`; Korea Central | `https://exam-backend-kr.delightfulflower-b00f03e2.koreacentral.azurecontainerapps.io`; provisioning `Succeeded`, running `Running` |
| Backend revision | `exam-backend-kr--latest`; single active revision mode | Revision reported active with 100% traffic; created `2026-12-07T07:30:19.7475025` |
| Backend image | `ghcr.io/johannguyen015/exam-backend:v1` | Tag only; it does **not** identify the running commit or immutable image digest |

Azure Static Web Apps metadata fields `repositoryUrl`, `branch`, and `buildProperties` were reported as null. The frontend build and deployment process is therefore **UNVERIFIED**.

## Reported runtime checks

The supplied audit reports `GET <backend URL>/health` returned HTTP 200 with:

```json
{"status":"healthy","service":"backend","environment":"production"}
```

It reports `/healthz`, `/api/health`, and `/api/v1/health` returned 404. `/health` is the application health route.

Chrome DevTools Network reportedly showed the production frontend requesting the backend URL directly, including a workspace-list request under `/api/sessions/workspace-list`; the request returned JSON with list and pagination metadata. The frontend is therefore reported to call Azure Container Apps directly, rather than Cloud Run. This also explains why an HTML response from the Static Web App at its own `/api/health` path would not test backend health.

Code inspection confirms REST and SSE share the frontend `API_BASE_URL`: Axios uses it as its base URL and `useSSE` constructs the EventSource URL from it. The default is relative `/api`; the exact production `VITE_API_BASE_URL` value and the build mechanism that supplied the observed direct backend URL remain **UNVERIFIED**.

## Read-only checks

Run from PowerShell after `az login` and `gh auth login`. These commands inspect the named resources and print no secrets or deployment tokens.

```powershell
$rg = 'rg-isomorphic-exam'
$swa = 'exam-frontend'
$app = 'exam-backend-kr'

# Confirm the active Azure account/subscription (IDs are resource metadata).
az account show --query '{name:name, state:state, tenantId:tenantId}' -o json

# Static Web App resource metadata; avoid querying deployment secrets.
az staticwebapp show --name $swa --resource-group $rg `
  --query '{name:name, location:location, defaultHostname:defaultHostname, repositoryUrl:repositoryUrl, branch:branch, buildProperties:buildProperties}' -o json

# Container App endpoint, provisioning and revision mode.
az containerapp show --name $app --resource-group $rg `
  --query '{name:name, location:location, provisioningState:properties.provisioningState, runningStatus:properties.runningStatus, fqdn:properties.configuration.ingress.fqdn, revisionMode:properties.configuration.activeRevisionsMode}' -o json

# Active revisions and traffic split.
az containerapp revision list --name $app --resource-group $rg `
  --query "[].{name:name, active:properties.active, created:properties.createdTime, image:properties.template.containers[0].image, traffic:properties.trafficWeight}" -o table
az containerapp ingress traffic show --name $app --resource-group $rg -o json

# Probe the application liveness route.
Invoke-WebRequest -Uri 'https://exam-backend-kr.delightfulflower-b00f03e2.koreacentral.azurecontainerapps.io/health' -Method Get

# List workflow names and recent runs without secrets.
gh workflow list --all --repo Computational-Thinking-Project/isomorphic-exam-synthesizer
gh run list --repo Computational-Thinking-Project/isomorphic-exam-synthesizer --limit 20
```

Do not use commands that display app settings, container environment values, registry credentials, publishing/deployment profiles, or secrets in shared logs. To check configuration, request only approved variable names or boolean presence from the resource owner, without values.

## Unknowns and deployment risks

All items below remain **UNVERIFIED** unless a dated evidence record is added:

- Production commit SHA and immutable image digest behind tag `v1`.
- GHCR build/push workflow, authentication mechanism, and exact deploy operator/process.
- Static Web Apps build/deploy process and production `VITE_API_BASE_URL` injection.
- Current backend runtime configuration, exact CORS allowlist, SSE origin behavior, timeouts, concurrency, and secret presence/status.
- Current Supabase migration ledger/schema, including migrations 037, 038, 039, and 040; Storage/Auth runtime configuration.
- Gemini runtime connectivity/configuration.
- Recoverable prior revision/image and tested rollback procedure.

The source tree currently contains migrations 037, 039, and 040 but not 038. Git history has migration 038 (`038_union_variation_policy.sql`) on `codex/generation-union-policy`, not on the deployment branch. Current application code consumes `variation_policy`; reconcile the owning change and production ledger before release. Do not recreate the migration or infer production application state from filenames.

The repository contains credential-shaped Supabase values in `.env.example`. Their active/placeholder status is unresolved. Confirm whether any high-privilege value was ever valid or used; if so, follow the credential owner's revocation/rotation procedure before deployment. Do not copy credential values into this document or logs.

## Safe release and rollback principles

1. Refresh the Azure account/subscription and resource/revision inventory, production API base URL, CORS and SSE checks before each release.
2. Confirm the exact source SHA and immutable GHCR digest, database compatibility and migration state; obtain the required independent approval before writes.
3. Apply only reviewed, missing, backward-compatible migrations under the database owner's authorization. Then deploy the backend and verify health/readiness and traffic before deploying the frontend built with the confirmed API URL.
4. Smoke-test read-only routes first. Use only explicitly authorized test accounts/resources for workflows that write data.
5. For rollback, use the platform's previously observed healthy revision/image and frontend deployment artifact only after confirming they remain available and compatible with the applied schema. The command, target revision, artifact retention, and database rollback path are **UNVERIFIED**; do not improvise a rollback command or reverse a migration.
