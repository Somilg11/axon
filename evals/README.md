# Agent evaluations

`triage-cases.json` contains 50 labelled tickets. It covers payment, refund, shipping,
account, and subscription issues, including injection and explicit human-request cases.

Run `pnpm --filter @axon/agents eval` after configuring a provider key in the root `.env`.
The runner uses the same versioned prompt and strict output schema as the application.
It writes exact provider/model attribution and token/cost totals to `triage-report.json`.
The 90% target is provisional, not an agreed production acceptance threshold.

When no provider is configured, the report records `blocked_missing_provider`, zero
evaluated tickets, and null accuracy. Controlled-response tests prove runtime boundaries;
they do not establish live model quality. A passing live report remains a Phase 5 exit gate.

The investigation integration test exercises the real seeded webhook-failure pattern
through the gateway and application database role, with only the model response controlled.
Live root-cause accuracy across a broader investigation dataset remains an acceptance gate.

Knowledge retrieval has a separate six-query synthetic corpus in `knowledge-cases.json`.
Run `pnpm --filter @axon/api eval:knowledge` with PostgreSQL migrated and local models
provisioned. This exercises real HTTP routes, PostgreSQL text/vector retrieval, and local
ONNX embedding/reranking. It creates an isolated test tenant and removes its rows afterward.
`knowledge-report.json` records the embedding and reranker weight fingerprints, threshold,
and per-query outcomes. It covers paraphrases, a SKU, an error code, old/new policy dates,
and one unanswerable query. Its small size does not establish production calibration or
generated-answer quality. Phase 5/6 LLM acceptance gates remain independent.
