/**
 * The service layer.
 *
 * Extracted from `apps/api` in Phase 3 because the MCP gateway must reach the
 * same business logic, and the layering rule forbids one app importing another
 * (docs/architecture.md § Layering). §5.1 draws it the same way:
 *
 *     Agent → MCP Gateway → Service Layer → Database
 *                            ↑
 *                        HTTP API
 *
 * Both callers get the same invariants, the same audit writes, and the same
 * tenant scoping. A rule enforced in a route handler is a rule the gateway does
 * not have — which is exactly how an agent ends up able to do something a human
 * cannot.
 *
 * Identity services (login, tenant provisioning) deliberately stay in the API:
 * they are surface concerns, and no agent will ever call them.
 */
export * from './context.js'
export * from './pagination.js'
export * from './ledger.js'
export * from './serializers.js'
export * from './customer-service.js'
export * from './order-service.js'
export * from './payment-service.js'
export * from './refund-service.js'
export * from './conversation-service.js'
export * from './run-service.js'
export * from './visibility.js'
export * from './knowledge-service.js'
