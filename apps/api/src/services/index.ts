/**
 * API-only services.
 *
 * The domain services moved to `@axon/services` in Phase 3 so the MCP gateway
 * can reach the same logic. What remains here is surface: authentication and
 * tenant provisioning, neither of which an agent will ever call.
 */
export * from './auth-service.js'
export * from './organization-service.js'
export {
  createServiceContext,
  ConversationService,
  CustomerService,
  OrderService,
  PaymentService,
  RefundService,
  type ActorRef,
  type ServiceContext,
  type WriteOptions,
} from '@axon/services'
