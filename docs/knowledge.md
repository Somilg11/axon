# Phase 7 knowledge retrieval

Phase 7 provides reviewed Markdown publication, evidence retrieval, and an L0
extractive knowledge trace. It does not execute resolutions or send customer messages.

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
| POST | `/v1/knowledge` | `knowledge:write` | Index an immutable Markdown draft; requires `Idempotency-Key` |
| GET | `/v1/knowledge/:id` | `knowledge:read` | Review redacted source text, dates, metadata, and persisted rules |
| POST | `/v1/knowledge/:id/transitions` | `knowledge:write` | Publish a reviewed draft or archive a version; requires `Idempotency-Key` |
| POST | `/v1/knowledge/search` | `knowledge:read` | Preview evidence for a query, policy date, jurisdiction, and product line |

All knowledge endpoints require `x-axon-workspace` and a principal whose grants reach that
workspace. Fine-grained checks run before inference. Source versions are
immutable: ingesting the same body and source reference returns the existing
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
chunks and persisted in `kb_constraints` at ingestion.

The `search_knowledge` MCP tool is statically granted to knowledge, resolution,
verification, and human operator roles. It grants no publishing capability.
There is a four-call per-run limit and a 12-second execution timeout. Phase 8
must supply the order date from trusted state before using retrieved constraints.

## Publication review and policy lifecycle

New ingestion returns `DRAFT`; drafts are not searchable. The portal requires opening
**Review source** before enabling **Publish reviewed draft**. The API's explicit
publication action uses the existing `knowledge:write` permission. This is an
operator review workflow, not an enforced two-person approval system.

Publish with `{"action":"publish"}` or archive with `{"action":"archive"}` at the
transition endpoint. Published content, metadata, and extracted constraints remain
immutable. An archived version cannot be republished. Repeated transitions to the
current status return the document without a duplicate audit event.

To replace an active version, publish its successor with
`{"action":"publish","supersedesId":"<predecessor-id>"}`. The predecessor must be
published, share document type, jurisdiction, and product line, and be active at
the successor's start date. Its exclusive end becomes that date. The predecessor
remains published for historical retrieval. This date change, successor publication,
and both audit entries commit atomically. Other publication/archive transitions
in the workspace use the same transaction lock.

Publication rejects different values for the same constraint key across overlapping
published sources in the same jurisdiction and product line. Equal declarations and
disjoint validity intervals are allowed. A third conflicting source rolls back the
entire supersession. Constraint reads also reject pre-existing conflicting authority.
The system does not choose a winner using relevance scores or model output.

## Extractive knowledge traces

A conversation now exposes **Knowledge evidence trace**. It starts a `knowledge`
run through `POST /v1/runs`, with an explicit `knowledge` object using the search
schema (query, `asOf`, jurisdiction, product line, optional limit). The policy date
and metadata are operator supplied and persisted in `KNOWLEDGE_REQUEST`. They do
not establish trusted policy authority for autonomous actions; Phase 8 must derive
those values from order state. Knowledge runs require conversation read, run execute,
and workspace knowledge read authorization.

The worker calls `search_knowledge` through the MCP gateway as `knowledge_agent`,
persists the result in the evidence store and `KNOWLEDGE_RETRIEVAL`, then rechecks
publication and validity before `KNOWLEDGE_SYNTHESIS`. The draft contains at most
five complete verbatim sentences, with chunk citations, each at most 800 UTF-8
bytes. Long sentences are skipped instead of truncated. The provenance helper checks
every excerpt against its source, preserving qualifiers and negations.

This deterministic extractive step uses no LLM tokens and works without a provider
key when the local retrieval models are available. It is not abstractive synthesis
or an evaluation of semantic entailment. Retrieved text remains untrusted quotation.
Insufficient supported evidence fails the synthesis step, records `grounding_failure`,
increments `axon_grounding_failures_total`, and persists an escalation for human
review. Successful traces end at `SHADOW_COMPLETE`; neither outcome sends messages
or mutates business records. Existing in-process worker durability limits still apply.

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
namespace creation authorization, and direct partition grants. Lifecycle tests cover
draft exclusion, reader and foreign-tenant denials, archive exclusion, effective-date
supersession, conflicting and concurrent publication, transactional rollback, cited
knowledge replay, and unsupported-query escalation.

`evals/knowledge-report.json` records a separate six-query evaluation with real
local models and PostgreSQL. The corpus covers exact codes/SKUs, paraphrases,
policy-date changes, and an unanswerable question. It is a small regression
baseline, not production acceptance or generated-answer evaluation.

## Remaining Phase 7 work

- PDF/DOCX ingestion, helpdesk connectors, resolved-ticket mining, and structured Q&A sources.
- Tokenizer-based 400 to 800 token chunk targets. Current chunks use a conservative
  800-byte ceiling and up to 120 bytes of overlap, retaining heading boundaries.
- BM25 lexical scoring. Current full-text search uses Postgres `ts_rank_cd`.
- Abstractive knowledge synthesis with generated-claim grounding evaluation. Current
  traces use complete verbatim excerpts and conservative provenance checks.
- Enforced independent publication approval, if required by product policy. The current
  review workflow uses `knowledge:write` for both ingestion and publication.
- Persistent gap detection, embedding clusters, and missing-article drafting.
- A broader retrieval corpus, reranker calibration, generated-answer grounding evaluation,
  and production acceptance thresholds.

Phase 8 remains unstarted. The earlier schema review and live triage/investigation
LLM evaluation gates also remain open.
