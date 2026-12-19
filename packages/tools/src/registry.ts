/**
 * The tool registry.
 *
 * Two properties matter more than anything else here:
 *
 * **There is no runtime discovery.** A tool exists because it was written into
 * the catalogue and shipped. An agent cannot enumerate beyond its grants,
 * cannot register a tool, and cannot reach one that is not in this map. §5.5
 * relies on that: the allowlist per agent role is static and cannot be modified
 * at runtime, so no prompt can widen it.
 *
 * **Anything unknown is PROHIBITED.** A name that misses is not a 404 to be
 * retried — it is a blocked call and an alert (§7.1), because the only ways to
 * reach one are a bug or an attempt.
 */
import { ForbiddenError, NotFoundError } from '@axon/core'
import type { AgentRole, AnyToolDefinition, ToolDefinition } from './types.js'
import type { z } from 'zod'

export class ToolRegistry {
  private readonly tools = new Map<string, AnyToolDefinition>()

  register<S extends z.ZodTypeAny, R>(tool: ToolDefinition<S, R>): void {
    if (this.tools.has(tool.name)) {
      throw new Error(`Tool "${tool.name}" is already registered.`)
    }
    this.tools.set(tool.name, tool as unknown as AnyToolDefinition)
  }

  registerAll(tools: ReadonlyArray<ToolDefinition<never, never>>): void {
    for (const tool of tools) this.register(tool as unknown as ToolDefinition)
  }

  get(name: string): AnyToolDefinition | undefined {
    return this.tools.get(name)
  }

  /**
   * Resolves a tool for a caller, or refuses.
   *
   * The two failures are deliberately different. An unknown name is a 404 with
   * an alert-worthy log; a known name the caller may not use is a 403. Merging
   * them into one response would hide which tools exist, but it would also hide
   * a real attack behind ordinary noise.
   */
  resolve(name: string, role: AgentRole): AnyToolDefinition {
    const tool = this.tools.get(name)
    if (!tool) {
      throw new NotFoundError('Tool', name)
    }
    if (!tool.authorization.roles.includes(role)) {
      throw new ForbiddenError(`Agent role "${role}" does not hold tool "${name}".`, {
        tool: name,
        role,
      })
    }
    return tool
  }

  /**
   * The tools a role may call.
   *
   * This is also what gets rendered into a model's tool schema, filtered per
   * agent state (§4.3): the triage agent is never SHOWN `create_refund`, rather
   * than being told not to use it.
   */
  forRole(role: AgentRole): AnyToolDefinition[] {
    return [...this.tools.values()].filter((tool) => tool.authorization.roles.includes(role))
  }

  all(): AnyToolDefinition[] {
    return [...this.tools.values()]
  }

  get size(): number {
    return this.tools.size
  }
}
