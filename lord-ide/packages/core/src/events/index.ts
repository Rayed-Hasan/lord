// LORD IDE — Typed Event Bus

type EventHandler<T = unknown> = (payload: T) => void | Promise<void>;

interface EventMap {
  [event: string]: unknown;
}

/**
 * LORD IDE typed event bus.
 * Used for communication between the agent runtime, MCP hub,
 * testing layer, and the IDE shell.
 */
export class LordEventBus<TEvents extends EventMap = EventMap> {
  private readonly handlers = new Map<string, Set<EventHandler>>();

  /** Subscribe to an event */
  on<K extends keyof TEvents & string>(
    event: K,
    handler: EventHandler<TEvents[K]>,
  ): () => void {
    if (!this.handlers.has(event)) {
      this.handlers.set(event, new Set());
    }
    this.handlers.get(event)!.add(handler as EventHandler);

    // Return unsubscribe function
    return () => this.off(event, handler);
  }

  /** Unsubscribe from an event */
  off<K extends keyof TEvents & string>(
    event: K,
    handler: EventHandler<TEvents[K]>,
  ): void {
    this.handlers.get(event)?.delete(handler as EventHandler);
  }

  /** Emit an event to all subscribers */
  async emit<K extends keyof TEvents & string>(
    event: K,
    payload: TEvents[K],
  ): Promise<void> {
    const eventHandlers = this.handlers.get(event);
    if (!eventHandlers) return;

    const promises: Promise<void>[] = [];
    for (const handler of eventHandlers) {
      const result = handler(payload);
      if (result instanceof Promise) {
        promises.push(result);
      }
    }
    await Promise.allSettled(promises);
  }

  /** Subscribe to an event once */
  once<K extends keyof TEvents & string>(
    event: K,
    handler: EventHandler<TEvents[K]>,
  ): void {
    const wrapper: EventHandler<TEvents[K]> = async (payload) => {
      this.off(event, wrapper);
      await handler(payload);
    };
    this.on(event, wrapper);
  }

  /** Remove all handlers for an event (or all events) */
  removeAll(event?: string): void {
    if (event) {
      this.handlers.delete(event);
    } else {
      this.handlers.clear();
    }
  }
}

/** Singleton global event bus for LORD IDE */
export const lordBus = new LordEventBus();
