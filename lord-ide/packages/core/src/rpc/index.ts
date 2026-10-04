// LORD IDE — RPC Bridge (Phase 1.2)
// Transport-agnostic request/response + event channel connecting any
// renderer surface (Electron renderer, browser, TUI) to the LORD backend.
// On desktop the transport is Electron's MessagePort (ipcRenderer); on web
// it is a WebSocket; in tests it is an in-memory loopback — the protocol is
// identical, so surfaces stay portable.

import { generateId } from '../utils/index.js';

export interface RpcRequest {
  readonly kind: 'request';
  readonly id: string;
  readonly method: string;
  readonly params: unknown;
}

export interface RpcResponse {
  readonly kind: 'response';
  readonly id: string;
  readonly ok: boolean;
  readonly result?: unknown;
  readonly error?: { code: string; message: string };
}

export interface RpcEventMessage {
  readonly kind: 'event';
  readonly event: string;
  readonly payload: unknown;
}

export type RpcEnvelope = RpcRequest | RpcResponse | RpcEventMessage;

/** Anything that can carry serialized envelopes both ways. */
export interface RpcTransport {
  send(envelope: RpcEnvelope): void;
  onMessage(handler: (envelope: RpcEnvelope) => void): () => void;
}

export interface RpcHandlerContext {
  /** Signal aborted when the requesting surface disconnects. */
  signal?: AbortSignal;
}

export type RpcMethodHandler = (
  params: unknown,
  context: RpcHandlerContext,
) => unknown | Promise<unknown>;

export interface RpcServerError {
  code: 'METHOD_NOT_FOUND' | 'HANDLER_ERROR' | 'INVALID_PARAMS';
  message: string;
}

/**
 * Server side of the RPC bridge. Register typed methods; the dispatcher
 * serializes responses back over the transport.
 */
export class RpcServer {
  private readonly methods = new Map<string, RpcMethodHandler>();
  private readonly disposables: Array<() => void> = [];

  constructor(private readonly transport: RpcTransport) {
    this.disposables.push(
      transport.onMessage((envelope) => {
        if (envelope.kind !== 'request') return;
        void this.handle(envelope);
      }),
    );
  }

  public register(method: string, handler: RpcMethodHandler): () => void {
    this.methods.set(method, handler);
    return () => this.methods.delete(method);
  }

  public unregister(method: string): void {
    this.methods.delete(method);
  }

  /** Push an event to the connected surface. */
  public notify(event: string, payload: unknown): void {
    this.transport.send({ kind: 'event', event, payload });
  }

  private async handle(request: RpcRequest): Promise<void> {
    const handler = this.methods.get(request.method);
    if (!handler) {
      this.transport.send({
        kind: 'response',
        id: request.id,
        ok: false,
        error: { code: 'METHOD_NOT_FOUND', message: `No handler for '${request.method}'` },
      });
      return;
    }
    try {
      const result = await handler(request.params, {});
      this.transport.send({ kind: 'response', id: request.id, ok: true, result });
    } catch (err) {
      this.transport.send({
        kind: 'response',
        id: request.id,
        ok: false,
        error: {
          code: 'HANDLER_ERROR',
          message: err instanceof Error ? err.message : String(err),
        },
      });
    }
  }

  public dispose(): void {
    for (const d of this.disposables) d();
    this.methods.clear();
  }
}

/** Thrown by handlers to return structured INVALID_PARAMS errors. */
export class RpcParamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RpcParamError';
  }
}

/**
 * Client side of the RPC bridge. Typed `call()` with per-call timeout and
 * `on()` for backend events.
 */
export class RpcClient {
  private readonly pending = new Map<
    string,
    { resolve: (v: unknown) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout> | null }
  >();
  private readonly eventHandlers = new Map<string, Set<(payload: unknown) => void>>();
  private readonly disposables: Array<() => void> = [];

  constructor(
    private readonly transport: RpcTransport,
    private readonly defaultTimeoutMs = 30_000,
  ) {
    this.disposables.push(
      transport.onMessage((envelope) => {
        if (envelope.kind === 'response') {
          const entry = this.pending.get(envelope.id);
          if (!entry) return;
          this.pending.delete(envelope.id);
          if (entry.timer) clearTimeout(entry.timer);
          if (envelope.ok) entry.resolve(envelope.result);
          else entry.reject(new Error(envelope.error?.message ?? 'RPC failed'));
        } else if (envelope.kind === 'event') {
          const handlers = this.eventHandlers.get(envelope.event);
          if (handlers) {
            for (const h of handlers) h(envelope.payload);
          }
        }
      }),
    );
  }

  public call<T>(method: string, params?: unknown, timeoutMs?: number): Promise<T> {
    const id = generateId();
    return new Promise<T>((resolve, reject) => {
      const timer =
        timeoutMs && timeoutMs > 0
          ? setTimeout(() => {
              this.pending.delete(id);
              reject(new Error(`RPC '${method}' timed out after ${timeoutMs}ms`));
            }, timeoutMs)
          : null;

      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject, timer });
      this.transport.send({ kind: 'request', id, method, params: params ?? null });
    });
  }

  public on(event: string, handler: (payload: unknown) => void): () => void {
    if (!this.eventHandlers.has(event)) this.eventHandlers.set(event, new Set());
    this.eventHandlers.get(event)!.add(handler);
    return () => this.eventHandlers.get(event)?.delete(handler);
  }

  public dispose(): void {
    for (const entry of this.pending.values()) {
      if (entry.timer) clearTimeout(entry.timer);
      entry.reject(new Error('RpcClient disposed'));
    }
    this.pending.clear();
    this.eventHandlers.clear();
    for (const d of this.disposables) d();
  }
}

// ─── Built-in transports ──────────────────────────────────────────────────────

/** In-memory loopback — wires a client directly to a server (tests, TUI). */
export function createLoopbackTransport(
  serverSide: (envelope: RpcEnvelope) => void,
): { client: RpcTransport; server: RpcTransport } {
  const clientHandlers = new Set<(e: RpcEnvelope) => void>();
  const serverHandlers = new Set<(e: RpcEnvelope) => void>();

  return {
    client: {
      send: (e) => serverHandlers.forEach((h) => h(e)),
      onMessage: (h) => {
        clientHandlers.add(h);
        return () => clientHandlers.delete(h);
      },
    },
    server: {
      send: (e) => clientHandlers.forEach((h) => h(e)),
      onMessage: (h) => {
        serverHandlers.add(h);
        return () => serverHandlers.delete(h);
      },
    },
  };
}

/** Browser transport over WebSocket with auto-reconnect backoff. */
export class WebSocketRpcTransport implements RpcTransport {
  private ws: WebSocket | null = null;
  private readonly handlers = new Set<(e: RpcEnvelope) => void>();
  private readonly queue: RpcEnvelope[] = [];
  private reconnectAttempt = 0;
  private closedByUser = false;

  constructor(private readonly url: string) {
    this.connect();
  }

  private connect(): void {
    try {
      this.ws = new WebSocket(this.url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws.onopen = () => {
      this.reconnectAttempt = 0;
      while (this.queue.length > 0) {
        const e = this.queue.shift()!;
        this.send(e);
      }
    };
    this.ws.onmessage = (msg) => {
      try {
        const envelope = JSON.parse(String(msg.data)) as RpcEnvelope;
        for (const h of this.handlers) h(envelope);
      } catch {
        /* malformed frame — ignore */
      }
    };
    this.ws.onclose = () => {
      this.ws = null;
      if (!this.closedByUser) this.scheduleReconnect();
    };
    this.ws.onerror = () => {
      /* onclose follows */
    };
  }

  private scheduleReconnect(): void {
    const delay = Math.min(500 * Math.pow(2, this.reconnectAttempt++), 8_000);
    setTimeout(() => {
      if (!this.closedByUser) this.connect();
    }, delay);
  }

  public send(envelope: RpcEnvelope): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(envelope));
    } else if (this.queue.length < 1_000) {
      this.queue.push(envelope);
    }
  }

  public onMessage(handler: (e: RpcEnvelope) => void): () => void {
    this.handlers.add(handler);
    return () => this.handlers.delete(handler);
  }

  public close(): void {
    this.closedByUser = true;
    this.ws?.close();
    this.ws = null;
  }
}
