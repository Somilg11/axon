# Direction

**Axon is a customer support bot that answers only from policy you published, shows
the source, and hands everything else to your team.**

The customer is a product team that already has an app, a backend, and a support
inbox. They want fewer repeat questions without risking a made-up answer.

## What that rules in and out

| In | Out, for now |
| --- | --- |
| Published, versioned policy as the only source of answers | Free-form generated answers |
| A cited answer or an explicit handoff | Confidence scores shown to customers |
| One server-to-server endpoint | Refunds, order changes, any customer write |
| Showing teams what the bot could not answer | Being the helpdesk |

The repository also contains a larger idea: autonomous agents that investigate and
resolve payment issues ([specification](axon.md), [phases](phases.md)). That work
stays in shadow mode and is not the product being sold. When the two compete for
time, the support bot wins. `apps/ingest` and `apps/orchestrator` are skeletons for
that later work; they do nothing yet and are not deployed.

## Plan

Ordered by what most limits a real customer. Each item names its finish line.

### 1. Answer more real questions

The weakest part of the product. After retrieval, the matcher needs every
significant word of the question to appear in one policy section, so ordinary
phrasing often becomes a handoff. Headings and regular word endings now count,
which helps; synonyms ("cost" and "price") still do not.

- Collect 100 or more real or realistic questions, each labelled with the expected
  section or "hand off".
- Report coverage and wrong-answer rate separately. A wrong answer costs more.
- Then add a semantic answerability check behind that evaluation.

*Done when:* coverage improves on the labelled set with no new wrong answers.

### 2. Close the loop on handoffs

A handoff is only a response today; nobody is told and nothing improves.

- An "Unanswered" view that groups handed-off questions per bot.
- "Draft an answer" from a group, into the existing review and publish flow.
- A signed webhook on handoff, so a customer's helpdesk can open the ticket.

*Done when:* a handed-off question can become a published answer without leaving Axon.

### 3. Open the front door

Signup is closed in production because these are missing.

- Email verification, password reset, and teammate invitations. Needs a choice of
  email provider.
- MFA enrollment in the portal. The API verifies codes, but there is no screen to
  enroll.
- Key rotation with an overlap window, so rotating does not interrupt traffic.

*Done when:* a new team can join and recover access without an operator.

### 4. Operate it

- Scheduled backups and a rehearsed restore.
- Retention: customer questions are stored, redacted, with no expiry. Needs a
  decision on the default period, then a purge job.
- Alerts on readiness, 5xx rate, and handoff rate. Metrics exist; nothing watches them.
- A load test, to replace the fixed limits (30 messages a minute and four at once
  per bot) with measured ones.

*Done when:* a restore has been rehearsed and an outage pages someone.

### 5. Later

An embeddable chat widget, PDF and help-center import, read-only order lookup, and
billing. Each depends on the four above.
