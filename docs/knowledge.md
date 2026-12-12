# Phase 7 knowledge retrieval

The first increment provides Markdown publication and evidence retrieval. It does
not execute resolutions or add a knowledge step to the existing shadow workflow.

## Local setup

```bash
pnpm --filter @axon/knowledge models:prepare
pnpm --filter @axon/knowledge models:check
pnpm db:generate
pnpm --filter @axon/db migrate:deploy
pnpm --filter @axon/api eval:knowledge
```

The provisioning command downloads two public ONNX models into the ignored root
`models/` directory: `Xenova/all-MiniLM-L6-v2` and
`Xenova/ms-marco-MiniLM-L-6-v2`. It resolves immutable repository revisions and
records weight SHA-256 hashes in `models/manifest.json`. The embedding fingerprint
is stored with every chunk. A changed embedding model requires reindexing; search
does not compare incompatible model namespaces. The evaluation report identifies
both model fingerprints.
The serving process verifies both weight files against their recorded hashes
before the first inference. Partial or stale provisioning fails closed.

Provision models before starting the API or MCP gateway. Restart those processes
after replacing a model. Set `AXON_KNOWLEDGE_MODEL_PATH` to an absolute directory
to override the default root model directory. Model serving has remote downloads
disabled, and document text stays in the local inference process. Missing model
files fail the operation; there is no lexical-only fallback presented as hybrid
retrieval. `onnxruntime-node` has an explicit pnpm build-script allowance because
the local inference adapter requires its native runtime.
The API and gateway declare the transformer runtime as a deployment dependency
and keep it external to their bundles. Bundling its native loader into ESM
breaks runtime loading even when compilation succeeds.

## Public surfaces

The protected `/knowledge` portal uses the public API:

| Method | Path | Permission | Behavior |
| --- | --- | --- | --- |
| GET | `/v1/knowledge` | `knowledge:read` | Latest 100 source versions in the selected workspace |
| POST | `/v1/knowledge` | `knowledge:write` | Publish and index a Markdown source; requires `Idempotency-Key` |
| POST | `/v1/knowledge/search` | `knowledge:read` | Preview evidence for a query, policy date, jurisdiction, and product line |

All three require `x-axon-workspace` and a principal whose grants reach that
workspace. Fine-grained checks run before inference. Source versions are
immutable: publishing the same body and source reference returns the existing
document; changed content requires a new reference. The content, embeddings,
constraints, and `knowledge.document_indexed` audit entry commit atomically.
Model work runs outside HTTP database transactions.

Ingestion accepts an optional explicit declaration:

````markdown
```axon-constraints
{"max_auto_refund_inr":5000,"refund_window_days":30}
```
````

The portal exposes these values as typed form fields. INR amounts here are
integer rupees, matching the specification key; Phase 8 must convert them to
minor units before comparing money. Unknown keys, malformed JSON, negative
values, fractional values, and multiple declarations are rejected. Prose is
never interpreted as permission. The declaration is removed from searchable
chunks and persisted in `kb_constraints` at publication.

The `search_knowledge` MCP tool is statically granted to knowledge, resolution,
verification, and human operator roles. It grants no publishing capability.
There is a four-call per-run limit and a 12-second execution timeout. Phase 8
must supply the order date from trusted state before using retrieved constraints.

## Retrieval and isolation

Every workspace has its own Postgres partition, local HNSW cosine index, and GIN
text index. A narrow security-definer function creates only the namespace of a
workspace that belongs to the tenant transaction. Application queries use the
RLS-protected parent. Direct access to partitions is revoked, including grants
inherited from the Phase 2 default privileges. Compound foreign keys prevent a
chunk or constraint from referring to a document in another organization or workspace.

Both retrieval branches apply the same filters: organization, workspace,
publication status, embedding fingerprint, jurisdiction, product line, and
`effectiveFrom <= asOf < effectiveTo`. A null end date has no upper bound.
Each branch returns at most 20 candidates. Reciprocal Rank Fusion selects the
top 20 for cross-encoder reranking. Publication status and dates are rechecked
after inference. An archived or expired source cannot supply constraints.

The provisional reranker threshold is `0.02`. This is a model-specific relevance
score, not calibrated confidence. Initial live evaluation showed the short query
"What is the refund window?" scoring about `0.029` for the relevant policy,
while the unrelated weather query scored about `0.000013`. Broader evaluation
must precede production use of this threshold.

`grounded: true` in a search result means relevant source passages were retrieved.
It does not validate a generated answer. The separate sentence-provenance helper
requires complete verbatim source sentences; it rejects partial quotations that
could omit a negation. It does not claim semantic entailment or confer authority.

## Verification

`packages/knowledge/test/knowledge.test.ts` covers strict constraint extraction,
PII scrubbing, Unicode and long-input bounds, rank fusion, malformed embeddings,
invented citations, and dropped negations. The API integration suite uses real
PostgreSQL with controlled model outputs to verify persistence, audit, immutable
versions, validity boundaries, metadata filtering, workspace/tenant isolation,
namespace creation authorization, and direct partition grants.

`evals/knowledge-report.json` records a separate six-query evaluation with real
local models and PostgreSQL. The corpus covers exact codes/SKUs, paraphrases,
policy-date changes, and an unanswerable question. It is a small regression
baseline, not production acceptance or generated-answer evaluation.

## Remaining Phase 7 work

- PDF/DOCX ingestion, helpdesk connectors, resolved-ticket mining, and structured Q&A sources.
- Tokenizer-based 400 to 800 token chunk targets. Current chunks use a conservative
  800-byte ceiling and up to 120 bytes of overlap, retaining heading boundaries.
- BM25 lexical scoring. Current full-text search uses Postgres `ts_rank_cd`.
- Policy version supersession, publication review, archive controls, and conflicting
  constraint handling. Curated fixtures use explicit non-overlapping validity ranges;
  retrieval currently returns constraints separately per source, without merging authority.
- A trace-integrated knowledge synthesis step, claim checking, and `grounding_failure`
  telemetry that routes failed drafts to humans. Current workflows remain L0 triage/investigation.
- Persistent gap detection, embedding clusters, and missing-article drafting.
- A broader retrieval corpus, reranker calibration, generated-answer grounding evaluation,
  and production acceptance thresholds.

Phase 8 remains unstarted. The earlier schema review and live triage/investigation
LLM evaluation gates also remain open.
