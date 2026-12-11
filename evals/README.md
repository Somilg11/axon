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
