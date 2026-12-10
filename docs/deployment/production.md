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

The `production` Environment contains secrets `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, and `AZURE_STATIC_WEB_APPS_API_TOKEN`, configured after explicit owner approval on 2026-12-10. Values were transferred directly without logging. No long-lived Azure client secret was created. OIDC identity `isomorphic-exam-github-production` has Contributor only on Container App `exam-backend-kr`; role assignment inventory showed no broader assignment. Federation issuer is `https://token.actions.githubusercontent.com`, subject is `repo:Computational-Thinking-Project@335308063/isomorphic-exam-synthesizer@1417861867:environment:production`, audience is `api://AzureADTokenExchange`. GitHub runner OIDC login and reading the scoped Container App passed in authentication-only run 48540357576, attempt 2. The first attempt exposed GitHub's ID-qualified subject; federation was corrected to that exact claim without broadening scope.

GHCR publishing now uses `GITHUB_TOKEN` with job permission `packages: write`. For the existing personal package, the owner must open package `exam-backend` → Package settings → Manage Actions access → Add repository → `Computational-Thinking-Project/isomorphic-exam-synthesizer`, role **Write**. This works for personal packages too; a PAT is not inherently required. Package access has not yet been verified: the local GitHub OAuth session lacks `read:packages` and the metadata API returned 403. Follow [GitHub's Actions access instructions](https://docs.github.com/en/packages/learn-github-packages/configuring-a-packages-access-control-and-visibility). Do not create a new package to bypass missing access.

The two public Supabase variables were copied from the observed production frontend bundle and backend configuration without displaying key values; frontend/backend project URLs match. The production bundle also contains the expected Azure backend origin. `RELEASE_READINESS_VERIFIED` remains unset and auto-deploy remains false.

Environment variables: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` (public browser configuration), and `RELEASE_READINESS_VERIFIED=true` only after credential exposure, recoverable backend digest, existing frontend artifact, and old-frontend/new-backend compatibility are checked. This gate remains unset while preparation is incomplete.

Live read-only inspection confirmed the Azure frontend origin in backend CORS and true values for lazy generation, EXT03 configured/OMR export, EXT04 rehearsal and private export. Existing registry uses `ghcr.io` with username `johannguyen015`. Keep registry credentials and runtime environment untouched during image updates. The workflow explicitly builds frontend API base URL with the backend `/api` suffix and matching feature flags.

Release artifacts retain frontend output and sanitized backend revision/image evidence for 90 days. An initial frontend rollback artifact is still required; do not treat downloading index.html alone as a complete backup. Before first release, resolve the existing `v1` image to its registry digest and confirm it is pullable. Manual backend rollback uses `az containerapp update --name exam-backend-kr --resource-group rg-isomorphic-exam --container-name exam-backend-kr --image <verified-prior-image@sha256:digest>`, then checks revision readiness and `/health`. Frontend rollback redeploys the complete retained prior build artifact using the existing SWA deployment token. Neither rollback runs SQL.

Preparation checks: actionlint passed, backend Ruff/Mypy and linux/amd64 Docker build passed locally; GitHub CI and Docker build passed on the commit linked above. Later commits need their own green run. OIDC configuration, GHCR push access, frontend rollback artifact and credential revocation evidence remain pending. No production image update has been executed.

The registry's `v1` tag resolved on 2026-12-10 to `ghcr.io/johannguyen015/exam-backend@sha256:2f4c722f4cc1dd8c6ea1b95efec8378bd5523454dcd00c0f1e1d6393a2d68f95`; local pull by digest succeeded. This proves availability of that registry artifact, not the digest actually loaded by the existing Azure revision. The revision metadata exposes only `v1`. GitHub artifact inventory returned no artifacts; SWA environment `default` was Ready, last updated `2026-12-07T07:40:39.919261+00:00`, with null source branch. Obtain the original complete deployed frontend build from its operator before first release; a rebuild from an unverified source SHA is not an equivalent rollback artifact.

Credential-shaped Supabase values were removed from the current `.env.example` during CI/CD preparation; backend keys are empty and public fields use placeholders. Historical commits still contain the old values. Their active/revoked status is unresolved. The earlier comparison with Azure secret-list output did not establish that the exposed value was inactive. The credential owner must confirm revocation/rotation before deployment. Do not copy values into this document or logs; removal from the example is not revocation.

After the initial automatic approval rejection, the owner explicitly approved scoped IAM and token transfer; setup then succeeded as recorded above. This authorization does not approve a production version update.

### Frontend recovery investigation

The local `frontend/dist` from 2026-12-10 differs from production. Rebuilding historical deployment-branch commit `c0cf98b9` with the local public Vite configuration and production backend `/api` URL succeeded. **SHA-256 byte comparisons matched production for `index.html`, `assets/index-DnI8TED0.js` and `assets/index-WqX_S3Ky.css`.** This is stronger evidence for that source/configuration than timestamp alone. Other static/media assets have not been compared; `staticwebapp.config.json` is not publicly readable (404), so this is a reconstructed recovery build, not a verified original deployment archive.

Complete rebuilt dist and comparison evidence are saved locally under ignored `outputs/deployment-rollback-c0cf98b9/` (`frontend-rebuilt.zip`, `verification.json`). Before accepting it as a fallback, the owner must acknowledge the remaining asset/platform-config limitation and keep the ZIP in the approved release-artifact location. No rebuild was deployed.

### Credential exposure follow-up

Historical `.env.example` at `259a7741` contains both a JWT claiming role `anon` (public client key type) and a JWT claiming role `service_role` (privileged legacy key type). Current file contains placeholders; historical values and any clones remain exposed. Decoding claims does not validate signatures or establish whether keys are active. Do not dismiss the privileged-key blocker without owner/project evidence.

For a valid exposed service-role key, the owner should follow [Supabase's leaked-key procedure](https://supabase.com/docs/guides/security/rotate-leaked-api-keys): create a replacement server secret key in Project Settings → API Keys; update backend secret `supabase-service-role-key` in Azure Container App → Secrets and the owner's local configuration; confirm SDK compatibility before switching. Replace any legacy anon consumers with publishable keys before deactivating legacy API keys. Then deactivate the legacy keys and revoke the legacy JWT signing secret through the signing-keys migration procedure. This can invalidate existing clients/sessions; coordinate the cutover. Do not rotate automatically as part of this workflow, or assume updating an Azure secret alone refreshes every running revision. Record completion evidence without key values. No key rotation/revocation has been executed by this preparation task.

## Safe release and rollback principles

1. Refresh the Azure account/subscription and resource/revision inventory, production API base URL, CORS and SSE checks before each release.
2. Confirm the exact source SHA and immutable GHCR digest, database compatibility and migration state; obtain the required independent approval before writes.
3. Apply only reviewed, missing, backward-compatible migrations under the database owner's authorization. Then deploy the backend and verify health/readiness and traffic before deploying the frontend built with the confirmed API URL.
4. Smoke-test read-only routes first. Use only explicitly authorized test accounts/resources for workflows that write data.
5. For rollback, use the platform's previously observed healthy revision/image and frontend deployment artifact only after confirming they remain available and compatible with the applied schema. The command, target revision, artifact retention, and database rollback path are **UNVERIFIED**; do not improvise a rollback command or reverse a migration.

## Authentication-only verification

Run without deployment or repeated CI/build suites:

```powershell
gh workflow run deploy-production.yml --ref chore/azure-frontend-deploy -f verify_auth_only=true -f approve_deployment=false
```

This mode logs in via OIDC, reads only the scoped Container App, and probes GHCR access. The registry check first reads existing `v1`, then opens and cancels an empty blob upload; no blob, image, tag or manifest is published. Release, CI and Docker build jobs are skipped in this mode. Never combine this with release approval.

Run [48540357576](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/actions/runs/48540357576), attempt 2: Azure login and resource read PASS; GHCR manifest HEAD returned HTTP 403 before any upload was opened. Package owner must grant this repository Actions access, role Write. Rerun the failed auth job after access is granted. Auto-deploy remains false; readiness gate remains unset. No production release was performed.

## Organization GHCR package — owner decision 2026-12-10

New release destination: `ghcr.io/computational-thinking-project/exam-backend`. Keep personal package `ghcr.io/johannguyen015/exam-backend` and its known digest unchanged for rollback. Azure currently still uses the personal image; changing this document/workflow does not migrate the running app.

Workflow `publish-backend.yml` creates the organization package through first publish using repository `GITHUB_TOKEN` and `packages: write`. It runs on pushes changing `backend/**` or its workflow file, and supports manual dispatch once registered by GitHub. It only runs from `chore/azure-frontend-deploy`, independent of `AUTO_DEPLOY_ENABLED`, with no Azure login or deployment command. It builds the exact commit, scans the application payload before push, publishes the inspected SHA tag with source/revision OCI labels, and verifies package repository linkage using the GitHub API. No PAT or new registry is required.

```powershell
gh workflow run publish-backend.yml --ref chore/azure-frontend-deploy
```

Backend build context excludes `.env*`, test fixtures, uploads, generated outputs and database files. The publish scan checks application files for credential patterns, private key headers and forbidden data file types; it prints filenames only on failure. This is a bounded inspection, not proof that arbitrary encoded secrets or personal information cannot exist. Before making a package public, review the scan result and source/build context. Visibility remains private unless the owner separately changes it.

If first publish is denied, an organization owner should open Organization Settings → Packages → Package creation and allow creation of private container packages by the relevant role, then review repository Settings → Actions → General for organization restrictions on token write permissions. For an existing package, Package settings → Manage Actions access must give this repository Write. Do not create a PAT to work around an organization policy.

After inspection passes, the simplest proposed Azure pull setup is making this organization package public: package page → Package settings → Danger Zone → Change visibility → Public. This exposes all published image contents; obtain owner approval first. Then verify anonymous pull by immutable digest before proposing Azure image update. While private, Azure cannot pull this new namespace using the old personal-registry credential without verified access. No Azure registry or image configuration is changed by package publishing.

### First organization publish evidence

[Publish run 48547812410](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/actions/runs/48547812410) succeeded from commit `89b40e41d7d7e78a61c981452a0a06898b2523c7`: Docker build, application payload scan, GITHUB_TOKEN login/push, and package linkage verification all PASS. Published image:

```text
ghcr.io/computational-thinking-project/exam-backend@sha256:abbae270cd391fd5150183790622f498c54cb7536805c74717968478e057bd69
```

The package API returned repository `Computational-Thinking-Project/isomorphic-exam-synthesizer`, visibility **private**. This verifies publish access without PAT. The earlier 403 on the personal package is superseded for new releases; keep that package for rollback. Sanitized API evidence is an artifact named `package-verification-89b40e41d7d7e78a61c981452a0a06898b2523c7` on the run. The application image scan found no matching credentials or forbidden data files, with the bounded limitations described above; no claim of a comprehensive personal-data audit is made.

No organization settings change was required for creation. Proposed next operator step, after approving public visibility: open [organization package settings](https://github.com/orgs/Computational-Thinking-Project/packages/container/exam-backend/settings) → Danger Zone → Change visibility → Public, complete GitHub confirmation. Do not supply a PAT. Verify unauthenticated digest pull after the change. Visibility has not been changed by this task. AUTO_DEPLOY_ENABLED remains false, and the Azure image is still the old personal `v1`. Credential revocation and frontend recovery acceptance remain separate release gates.

## Release checkpoint — public pull and live credential exposure

On 2026-12-10, anonymous registry token/manifest GET returned HTTP 200 for organization digest `sha256:abbae270cd391fd5150183790622f498c54cb7536805c74717968478e057bd69`. Docker pull using a newly created empty Docker config succeeded for the same digest. The pinned SDK in that image accepts `sb_secret_` and `sb_publishable_` formats in an offline client-construction check; no real replacement credential was used. This does not establish live replacement-key authorization.

Owner accepted the reconstructed frontend recovery build and documented asset limitations. Keep the old personal backend package for rollback. AUTO_DEPLOY_ENABLED remains false.

**Credential gate remains NO-GO:** a HEAD request to `/rest/v1/` using the historical `.env.example` service-role credential from commit `259a7741` returned HTTP 200. No response body or user records were read. The credential is still accepted by the production gateway at the time checked; do not treat it as a harmless placeholder or as revoked. Values were never included in the evidence record.

Required owner credential maintenance before version deployment:

1. Supabase project Settings → API Keys: create a new server secret key. Keep it out of chat, Git and frontend VITE variables. Keep the existing public publishable key for public consumers.
2. Azure Portal → Container Apps → `exam-backend-kr` → Secrets: replace `supabase-service-role-key`. In Containers → Edit and deploy, preserve the current image and unrelated settings; replace backend `SUPABASE_ANON_KEY` with the project's public publishable key (or reference an appropriate secret). The existing service-role variable must retain its secret reference. Credential-only cutover/restart is a production maintenance action; it must be executed by the owner or separately authorized, not silently included in preparation.
3. Restart/redeploy the existing revision as needed so every active worker uses the replacement; clients/settings are cached. Confirm health and authenticated reads and check all other consumers before retiring old keys. Updating a secret in storage alone does not prove running workers switched.
4. Supabase Settings → API Keys: deactivate legacy anon/service-role keys after consumers switch. Follow Settings → JWT Signing Keys migration/revocation instructions to retire the legacy signing secret as prescribed by Supabase. Coordinate session invalidation. Do not run SQL or re-enable compromised keys for rollback.
5. Verify the historical credential is rejected and replacement read-only checks pass; record statuses without values. If the user cannot perform the cutover, stop for credential-maintenance authorization. Do not set release readiness or deploy a new version while this gate is open.

No credential rotation, Azure secret update/revision restart or production version deployment was executed by these checks.

## Owner release authorization — 2026-12-10

Owner explicitly accepted the still-active historical service-role credential exposure as a known security risk for this course project and deferred rotation. This is **risk acceptance, not remediation**. Keep credentials/JWT configuration unchanged; the previous credential NO-GO is superseded for this release by this owner decision. Owner also accepted the reconstructed frontend recovery build limitations and approved the first production version deployment. First release run: 48572091521, source `88db3bc7c7a045922275e9ab78beac46ed28cacf`. AUTO_DEPLOY_ENABLED remains false until smoke checks pass. No migration is authorized or included.

## First production rollout evidence — 2026-12-10

[Run 48573422945](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/actions/runs/48573422945) completed successfully. Frontend `/release.json` independently reports source commit `9e379b136ebb4157af04cdbfc176f466e8c782a1`. Active Azure revision `exam-backend-kr--latest` is Healthy and uses `ghcr.io/computational-thinking-project/exam-backend@sha256:d4329523f4dc69fae73fdf26a5e5434abc67a52266558088d3a2931e7e1cbe32`. Backend and frontend were built from that same commit. Frontend build and sanitized deployment evidence are retained as Actions artifacts on the run.

Earlier run 48572091521 applied a healthy backend image but failed because the workflow assumed Azure honored a requested revision suffix; no frontend upload occurred in that run. The workflow now waits for an actual active Healthy revision matching the immutable digest instead of inventing its name. Backend stayed healthy, so rollback was not necessary.

Pipeline health/CORS, frontend upload, release SHA check, login SPA route and unauthenticated REST smoke passed. Independent read-only checks returned `/health` 200, `/api/users/me` 401 without auth, and events route 401 for an invalid ticket, with the expected CORS origin. Supabase Auth settings indicate Google provider enabled. These checks do not establish authenticated OAuth success or complete business workflows.

Owner chose to perform browser smoke tests personally. Google login/session/logout, test-exam creation/source editing/Blueprint, generation/SSE progress/review, PDF/OMR export and grading acceptance remain pending owner results. AUTO_DEPLOY_ENABLED remains false until that smoke acceptance. Credentials and JWT configuration were preserved; exposure remains an accepted, unresolved security risk. No migration was run.

## Post-dev-merge production rollout — 2026-12-11

[Run 48638558667](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/actions/runs/48638558667) successfully deployed merge commit `17f3e50d58a6faaced69bb6454f1b3f8f94831f2` (includes dev `f71e5697`). Frontend `/release.json` independently matches that SHA. Active revision `exam-backend-kr--latest` is Healthy and runs organization image digest `sha256:32fa85bf888e0b1a767fc52de8f4820164f91f11a214f92de971e83618762db3`; `/health` returns 200 healthy. CI, production builds, CORS and pipeline HTTP smoke passed.

The seven function bodies defined by source migration 038 were found on the connected read-only Supabase database and all matched source after whitespace normalization. No migration SQL was executed. Credentials/JWT remained unchanged and the owner-accepted exposure risk remains unresolved.

Earlier authenticated UI smoke on the previous release passed workspace list, test-session creation/rename, source ingestion/edit/confirmation after reloading the old browser bundle. Test session: `061d3bef-3938-4097-b56b-3cdc722229e2`, label `SMOKE production 2026-12-10`. Blueprint returned API_SERVICE_UNAVAILABLE on that earlier release; it has not yet been retried against this merged rollout. Generation/SSE business progress, review, export and grading remain unverified. The isolated signed-in browser window was no longer available after deployment; resume from the test session when the owner reopens it. AUTO_DEPLOY_ENABLED remains false pending smoke acceptance; automation activation has not been claimed complete.

## Automatic deployment enabled by owner — 2026-12-11

Owner explicitly requested enabling auto-deploy immediately, superseding the previous activation wait for full UI smoke acceptance. Repository variable AUTO_DEPLOY_ENABLED is now true; there is no environment-scoped duplicate. Pushes to chore/azure-frontend-deploy run CI and Docker checks, then sequential backend/frontend deployment through Environment production. Other branches and pull requests cannot release. This documentation push is used to verify the actual automatic deployment path without another source-code change.

This activation does not mark pending UI/business smoke tests as passed: Blueprint retry on merged runtime, generation/SSE progress, review, exports and grading remain unverified. The known service-role credential exposure is still an owner-accepted unresolved security risk. No migration or credential change is included. To stop future automatic deployments: gh variable set AUTO_DEPLOY_ENABLED --body false (this does not cancel an already running release).
