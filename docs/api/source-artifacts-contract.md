# Canonical source artifact status (TASK-204 Q02)

Mapping profile **1.0**, pinned consumer evidence:
[BE2 contract at 7e9377f](https://github.com/Computational-Thinking-Project/isomorphic-exam-synthesizer/blob/7e9377fd75fbb19b732d4dc154254e8a8669d22d/docs/api/generation-config-endpoint.md),
backed by `015_stage2_canonical_w2_integration.sql` on that same commit.
This branch does not merge/deploy those generation RPCs. FE2 acceptance and
cross-PR integration remain pending; these are not locally merged consumers.

| Canonical dimension | Accepted public IDs (exact case) | FE label |
|---|---|---|
| values | NUMERICAL, parameter_variation | Thay đổi số liệu / tham số |
| context | context_swap | Đổi ngữ cảnh thực tế |
| wording, names, representation, option_order | none in public profile 1.0 | not exposed |

The callable AI service accepts canonical dimensions, while public configuration
accepts only the aliases above. Unknown/missing dimensions or malformed policy
fail closed. Known dimensions without a public alias are valid and yield no mode.
SHUFFLE and variable_inversion are not public modes. Ordering is separate.

GET `/api/sessions/{id}/source-artifacts` keeps all existing fields and adds
`supported_modes` from the **same RPC and lock** as readiness. Each mode is
`{id, label, description, question_count, is_available}`. Count distinct source
questions, including a mode once per question regardless of repeated transforms.
`is_available` is true exactly when count equals total_questions. Partial modes
remain in the list disabled. Sort by exact public ID. Labels reuse existing FE
metadata; FE2 still needs to adopt the canonical endpoint and confirm display.

| canonical_status | ready | supported_modes |
|---|---|---|
| pending | false | null |
| running | false | null |
| failed | false | null |
| ready | true | array of mode objects |
| ready, no mapped dimension (Original Clone / NONE-only) | true | [] |

Example mode array for a one-question values/context Blueprint:

```json
[
  {"id":"NUMERICAL","label":"Thay đổi số liệu / tham số","description":"Giữ nguyên cấu trúc đề bài toán, thay đổi tham số số học đảm bảo nghiệm đẹp.","question_count":1,"is_available":true},
  {"id":"context_swap","label":"Đổi ngữ cảnh thực tế","description":"Giữ nguyên mô hình giải tích, thay đổi tình huống hoặc đối tượng thực tiễn.","question_count":1,"is_available":true},
  {"id":"parameter_variation","label":"Thay đổi số liệu / tham số","description":"Giữ nguyên cấu trúc đề bài toán, thay đổi tham số số học đảm bảo nghiệm đẹp.","question_count":1,"is_available":true}
]
```

The production list always includes each confirmed question. Ready with [] is
valid; consumers must test `ready === true`. Never infer readiness from legacy
question_blueprints, absent fields or truthiness of modes. An empty transformations
array is invalid canonical v0.4.0 (schema minItems=1); test Original Clone using a
valid Blueprint whose transformations have only unmapped known dimensions.


## HTTP 503 failover policy — 10/12/2026

Authorized by Hùng for the Blueprint preparation failure; no schema/RPC/migration
change is required. Implemented on the dedicated 503 branch, pending peer review/merge.

- Shared gateway SDK calls returning HTTP 503 put that credential into transient
  cooldown until monotonic time plus `GEMINI_KEY_COOLDOWN_SECONDS` (default 30s).
  Selection skips it and dispatch rechecks after reserving budget. Concurrent
  failures never shorten cooldown; successful in-flight requests cannot clear it.
  The key becomes eligible at expiry in the same Pacific day, without restart.
  This cooldown is separate from HTTP 429 `available_at` and daily quota state.
- Retry limit (31/12/2026): a request gives up after four 503 responses per key plus one, always within its deadline.
  Priority `review` (one question, teacher waiting) keeps the earlier limit of two per key plus one.
- The gateway retries the same payload with other eligible keys. Every actual
  SDK dispatch has its own request reservation, observer event and concurrency
  slot. SDK retries remain disabled. Deadline, quota and durable permit errors
  retain their own codes and stop dispatch; they are not service-exhaustion proof.
- A single `generate_content()` permits at most `credential_count` SDK dispatches
  returning 503, even if cooldown expires during failover. Reusing an eligible key
  is allowed; the bound counts dispatches, not distinct credentials. Reaching the
  bound returns nonretryable `API_SERVICE_UNAVAILABLE`.
- When all non-disabled keys cool down, selection fails immediately without
  another budget reservation or waiting for recovery. The final application code is
  `API_SERVICE_UNAVAILABLE`, nonretryable by the extractor/generator. All-auth
  disablement stays `API_NO_AVAILABLE_KEYS`; mixed 503/quota exhaustion stays
  `API_RATE_LIMIT`. Generation exhaustion does not enable automatic clone fallback.
- Blueprint keeps 3 logical extraction/repair attempts. Its shared local request
  budget becomes `(3 + distinct_key_count) * total_question_count` to allow
  transport failover without consuming all logical repair attempts. This is a
  hard upper allowance, not a statement of actual provider calls. Extractor
  `metadata.requests` counts logical wrapper calls, not SDK dispatches; use the
  reservation counters to enforce the hard budget; observer events record
  dispatched attempts. A reservation can be charged without a provider send if
  a later deadline/recheck stops it. Neither counter proves remote receipt.
- Existing 360s per-source deadline and 420s DB lease remain. Other gateway
  consumers, including PDF and durable generation/review, keep their existing
  hard budgets; they may stop before every key is tried. CLI/legacy clients do
  not inherit shared-gateway rotation. No unlimited retry is introduced.
- `production[].error_code` may now expose the allowlisted code above. Stage 1
  shows exactly "Dịch vụ AI tạm thời không khả dụng. Vui lòng thử lại sau" when
  failed entries all carry that code. Mixed/unknown failures keep the generic
  message. Ready entries are preserved, Continue stays disabled, and an accepted
  retry uses the existing waiting/running guidance rather than a stale error.
- Cooldowns and quota counters are scoped to the running gateway/process. Restarting
  the process clears them; multiple workers/external CLI calls do not share them.
  This change does not provide durable cross-process cooldown or verify that
  configured keys belong to separate Google projects.
- Pending quota reservations carry their allocation day and are released once.
  Releasing an old-day hold never refunds the new day's count. A hold dispatched
  across midnight must atomically acquire current-day quota or reselect a key.
