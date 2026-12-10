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

Release scope confirmed by the deployment owner: functions for migrations 037, 039 and 040 were compared against Supabase; do not reapply them. Migration 038 belongs to the unmerged union-policy branch and is excluded from this release. Its absence is not a release prerequisite. Do not add or run it.

## CI/CD preparation checkpoint — 2026-12-10

`.github/workflows/deploy-production.yml` calls the existing CI workflow on the same commit, verifies the backend Docker build, and serializes releases using `production-deployment` concurrency. Only pushes or manual dispatch on `chore/azure-frontend-deploy` can release. A manual dispatch requires `approve_deployment=true`. Preparation run [48536887716](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/actions/runs/48536887716) passed all CI and Docker build jobs on `8309cbdc0603f55478d3e59986c7f53da2c12fe5`; release was skipped. This is not deployment evidence.

`AUTO_DEPLOY_ENABLED` now has a single source: a **repository variable**, currently `false`. The previous environment variable was removed. Job `if` evaluates before environment variables become available, so an environment-scoped switch must not be used. Missing configuration disables automatic deployment. Do not enable it until the first production release succeeds and the owner approves enabling automation.

The `production` Environment must contain secrets `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `AZURE_STATIC_WEB_APPS_API_TOKEN`, and `GHCR_PUSH_TOKEN`. The last token must authorize writing the existing personal package `ghcr.io/johannguyen015/exam-backend`; an organization repository's GITHUB_TOKEN does not establish this permission. Configure tokens through the GitHub Environment UI or interactive `gh secret set NAME --env production`; never paste values in chat or command literals.

Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (public browser configuration), and `RELEASE_READINESS_VERIFIED=true` only after credential exposure, recoverable backend digest, existing frontend artifact, and old-frontend/new-backend compatibility are checked. This gate remains unset while preparation is incomplete.

Live read-only inspection confirmed the Azure frontend origin in backend CORS and true values for lazy generation, EXT03 configured/OMR export, EXT04 rehearsal and private export. Existing registry uses `ghcr.io` with username `johannguyen015`. Keep registry credentials and runtime environment untouched during image updates. The workflow explicitly builds frontend API base URL with the backend `/api` suffix and matching feature flags.

Release artifacts retain frontend output and sanitized backend revision/image evidence for 90 days. An initial frontend rollback artifact is still required; do not treat downloading index.html alone as a complete backup. Before first release, resolve the existing `v1` image to its registry digest and confirm it is pullable. Manual backend rollback uses `az containerapp update --name exam-backend-kr --resource-group rg-isomorphic-exam --container-name exam-backend-kr --image <verified-prior-image@sha256:digest>`, then checks revision readiness and `/health`. Frontend rollback redeploys the complete retained prior build artifact using the existing SWA deployment token. Neither rollback runs SQL.

Preparation checks: actionlint passed, backend Ruff/Mypy and linux/amd64 Docker build passed locally; GitHub CI and Docker build passed on the commit linked above. Later commits need their own green run. OIDC configuration, GHCR push access, frontend rollback artifact and credential revocation evidence remain pending. No production image update has been executed.

The registry's `v1` tag resolved on 2026-12-10 to `ghcr.io/johannguyen015/exam-backend@sha256:2f4c722f4cc1dd8c6ea1b95efec8378bd5523454dcd00c0f1e1d6393a2d68f95`; local pull by digest succeeded. This proves availability of that registry artifact, not the digest actually loaded by the existing Azure revision. The revision metadata exposes only `v1`. GitHub artifact inventory returned no artifacts; SWA environment `default` was Ready, last updated `2026-12-07T07:40:39.919261+00:00`, with null source branch. Obtain the original complete deployed frontend build from its operator before first release; a rebuild from an unverified source SHA is not an equivalent rollback artifact.

Credential-shaped Supabase values were removed from the current `.env.example` during CI/CD preparation; backend keys are empty and public fields use placeholders. Historical commits still contain the old values. Their active/revoked status is unresolved. The earlier comparison with Azure secret-list output did not establish that the exposed value was inactive. The credential owner must confirm revocation/rotation before deployment. Do not copy values into this document or logs; removal from the example is not revocation.

OIDC/SWA setup was attempted but automatic approval review rejected it before execution: persistent IAM assignment and transfer of a deployment token require explicit scoped approval. The proposed identity is `isomorphic-exam-github-production`, federated subject `repo:Computational-Thinking-Project/isomorphic-exam-synthesizer:environment:production`, with Contributor scoped only to the existing `exam-backend-kr` resource. No identity, role assignment or deployment token secret was created by that attempt.

## Safe release and rollback principles

1. Refresh the Azure account/subscription and resource/revision inventory, production API base URL, CORS and SSE checks before each release.
2. Confirm the exact source SHA and immutable GHCR digest, database compatibility and migration state; obtain the required independent approval before writes.
3. Apply only reviewed, missing, backward-compatible migrations under the database owner's authorization. Then deploy the backend and verify health/readiness and traffic before deploying the frontend built with the confirmed API URL.
4. Smoke-test read-only routes first. Use only explicitly authorized test accounts/resources for workflows that write data.
5. For rollback, use the platform's previously observed healthy revision/image and frontend deployment artifact only after confirming they remain available and compatible with the applied schema. The command, target revision, artifact retention, and database rollback path are **UNVERIFIED**; do not improvise a rollback command or reverse a migration.
