/**
 * Ingestion Gateway — channel adapters and the webhook receiver (§3.1, §10).
 *
 * PHASE 0 SCOPE: process skeleton only.
 *
 * Phase 10 adds, in this order: web chat (ours, no third party), email, then
 * the Freshdesk adapter. Every channel normalises into one `Conversation`
 * shape; signature verification and dedupe happen before normalisation, so a
 * replayed or forged webhook never reaches the runtime.
 */
// Side-effect import, deliberately first — see apps/api/src/instrumentation.ts.
import './instrumentation.js'
import { runService } from './service.js'

void runService()
