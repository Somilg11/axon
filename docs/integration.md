# Integrate an Axon support bot

Your customer talks to **your app**. Your backend authenticates the customer and
calls Axon using your bot’s key. Axon replies with a cited answer or a handoff.
**Do not call Axon directly from a browser or mobile app.**

```text
Customer → Your web/mobile app → Your authenticated backend → Axon
Customer ← Your reply or human-support flow ← Your backend ← answer | handoff
```

## 1. Publish a policy and test the bot

1. In **Knowledge**, add a short Markdown FAQ. Use one topic per heading and include
   the caveats you want customers to see. Keep internal procedures and personal
   information out. Set the effective date, review the indexed draft and publish it.
2. In **Bots**, create a bot and select that published version. A version is pinned:
   after replacing it, use **Configure** to select the new version.
3. In **Playground**, test a supported question and an unsupported one. Confirm
   the supported answer cites the expected published version and the other hands off.
   Playground uses the saved bot settings and appears separately in Usage.

Example:

```markdown
# Pickup
Pickup is available at the front desk.

# Delivery
Delivery takes 30 to 45 minutes. Weather can delay delivery.
```

## 2. Save the integration key

Open the bot’s **Integration** page, confirm your account password, then choose
**Issue key**. Save the one-time value in your backend’s secret manager as
`AXON_INTEGRATION_KEY`. The dashboard only shows a prefix after you leave or copy it.
Use separate keys for separate bots. Rotating replaces the existing key immediately;
revoking it blocks new requests. Coordinate rotation with updating your backend.
Never put a key in client code, a URL, telemetry, screenshots or logs.

## 3. Send a message from your server

**Endpoint:** `POST /v1/chat` on the API origin shown in Integration. Use HTTPS for a
hosted API. The local loopback example is `http://127.0.0.1:4000/v1/chat`.

**Headers:** `Authorization: Bearer <integration key>` and
`Content-Type: application/json`. Do not forward browser cookies, the browser
`Origin`, or a workspace header. The key determines the bot and tenant.

| Field | Required value |
| --- | --- |
| `customer` | Opaque identifier mapped on your backend from the authenticated customer. Do not pass names, email addresses, card details or other personal data. |
| `session` | Opaque thread identifier from your backend. It groups transcripts; it does not provide multi-turn model memory. |
| `requestId` | UUID generated once for the logical customer message. Persist it if your app retries. |
| `question` | Support question, 1–500 characters after trimming. Do not include secrets or sensitive details. |

Both identifiers accept 1–80 letters, digits, hyphens or underscores. The JSON
body is capped at 4 KiB. Extra fields are rejected.

```ts
// Server-side Node.js. customerId and threadId come from authenticated app state.
export async function askAxon(
  customerId: string,
  threadId: string,
  persistedMessageId: string,
  question: string,
) {
  const endpoint = process.env.AXON_CHAT_URL
  const key = process.env.AXON_INTEGRATION_KEY
  if (!endpoint || !key) throw new Error('Axon integration is not configured.')

  return fetch(endpoint, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(35_000),
    headers: {
      authorization: 'Bearer ' + key,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      customer: customerId,
      session: threadId,
      requestId: persistedMessageId,
      question,
    }),
  })
}
```

For a first local request, load the key into the environment without typing the
value into shell history, then run:

```sh
curl --silent --show-error --fail-with-body \
  http://127.0.0.1:4000/v1/chat \
  -H "Authorization: Bearer $AXON_INTEGRATION_KEY" \
  -H "Content-Type: application/json" \
  -d '{
    "customer": "demo_customer",
    "session": "demo_thread",
    "requestId": "ab84717a-0023-4570-9614-c9f255dc6ced",
    "question": "Pickup?"
  }'
```

Use the same example UUID to verify a replay. For a new question, generate a new UUID.

## 4. Handle outcomes and retries

A successful HTTP response contains `outcome`, `answer`, `reason`, `lookup`,
`provider`, `failure`, `quota` and `citations`. Example of a local grounded result
(IDs and diagnostic strings may differ):

```json
{
  "outcome": "answered",
  "answer": "Pickup is available at the front desk.",
  "reason": "Published policy matched",
  "lookup": "No order lookup",
  "provider": "Local extractive",
  "failure": false,
  "quota": false,
  "citations": [
    {
      "title": "Store support FAQ",
      "version": "doc_example",
      "chunk": "chk_example",
      "excerpt": "Pickup is available at the front desk."
    }
  ]
}
```

- **`answered`:** Display the answer as plain text. Show the citation title and
  excerpt where useful. Use version and passage IDs for review; they are not URLs.
- **`handoff`:** Display Axon’s message or your own support fallback. Route the
  conversation through your existing support process. Axon does not open a
  ticket or contact the customer. Missing and unavailable evidence can both
  hand off; use diagnosis fields for operator review, not routing logic.
- **`failure` / `quota`:** Diagnostics can also accompany an answered result
  when a provider failed but local evidence was sufficient. Branch on
  `outcome`, not those flags.

| HTTP status | Backend handling |
| --- | --- |
| **200** | Render the returned outcome. A handoff is not a transport error. |
| **400 / 413** | Correct or shorten the input. Do not retry unchanged. |
| **401** | Check key, revocation and prohibited headers. Do not show the raw error to customers. |
| **409** | The request ID is already tied to other text in this bot/customer/session. Keep it for the original message; use a new UUID for a different message. |
| **429 / transient 5xx / timeout** | Honor `Retry-After` when present. Retry a small bounded number of times with backoff and **the identical payload and UUID**, then hand off if still unavailable. |

The current bot limit is 30 accepted messages per rolling minute across Integration
and Playground, with a separate API request limit. A bot answers up to four messages
at once, one at a time per conversation; beyond that it returns 429 with a short
`Retry-After`.
Successful replays return the stored response and do not count as another
accepted message. Keep customer and thread mappings server-owned; never let a
browser choose someone else’s account or a bot credential.

## 5. Verify the connection

Check **Usage** for this bot after the first server call. One accepted message
should appear under Integration. Replaying it should not increment accepted
traffic. Playground tests are separate. Exercise handoff and revoke a temporary
key to confirm it no longer works. A fresh key by itself does not confirm connectivity.

For a runnable reference, use the [synthetic customer app](demo.md). For the
public contract, see [OpenAPI](../packages/contracts/generated/openapi.json).
For hosting, see the [deployment runbook](deployment.md). Real order lookups,
refunds, billing, and external support tickets are not provided by this integration.
