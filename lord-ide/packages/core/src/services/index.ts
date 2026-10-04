// LORD IDE — Service Registry (Phase 1.3)
// Service-singleton DI container inspired by Void's `registerSingleton`
// pattern and IntelliJ's service locator. Services are registered once with
// a factory (lazy) or an instance (eager), and resolved anywhere by identifier.
//
// Usage:
//   const buffer = services.get(TextBufferService);       // lazy, cached
//   services.setInstance(ConfigService, configInstance);  // eager override
//   services.disposeAll();                                 // on window close

export type ServiceId<T> = string & { readonly __serviceType?: T };

/** Declares a service: an id plus a factory that receives the registry. */
export interface ServiceDescriptor<T> {
  id: ServiceId<T>;
  factory: (services: LordServiceRegistry) => T;
  /** Eagerly instantiate during `instantiateAll()` (startup warmup). */
  eager?: boolean;
}

export interface Disposable {
  dispose(): void | Promise<void>;
}

function isDisposable(value: unknown): value is Disposable {
  return (
    typeof value === 'object' &&
    value !== null &&
    (typeof (value as Disposable).dispose === 'function')
  );
}

/**
 * The LORD IDE service registry. One instance per process (renderer, main,
 * TUI). Services are lazily instantiated, cached for the process lifetime,
 * and disposed in reverse instantiation order on shutdown.
 */
export class LordServiceRegistry {
  private readonly descriptors = new Map<string, ServiceDescriptor<unknown>>();
  private readonly instances = new Map<string, unknown>();
  private readonly instantiationOrder: string[] = [];
  private disposed = false;

  /** Register a service factory. Re-registering the same id replaces it. */
  public register<T>(descriptor: ServiceDescriptor<T>): void {
    this.assertNotDisposed();
    // Replacing a descriptor invalidates any cached instance
    this.instances.delete(descriptor.id);
    this.descriptors.set(descriptor.id, descriptor as ServiceDescriptor<unknown>);
  }

  /** Register an already-constructed instance (tests, prebuilt services). */
  public setInstance<T>(id: ServiceId<T>, instance: T): void {
    this.assertNotDisposed();
    this.instances.set(id, instance);
  }

  /** Resolve a service, constructing it on first access. */
  public get<T>(id: ServiceId<T>): T {
    this.assertNotDisposed();
    const existing = this.instances.get(id);
    if (existing !== undefined) return existing as T;

    const descriptor = this.descriptors.get(id);
    if (!descriptor) {
      throw new Error(`Service not registered: ${String(id)}`);
    }

    const instance = descriptor.factory(this);
    this.instances.set(id, instance);
    this.instantiationOrder.push(id);
    return instance as T;
  }

  /** True when the service can be resolved (registered or already built). */
  public has<T>(id: ServiceId<T>): boolean {
    return this.descriptors.has(id) || this.instances.has(id);
  }

  /** True when the service instance has already been constructed. */
  public isInstantiated<T>(id: ServiceId<T>): boolean {
    return this.instances.has(id);
  }

  /** Build all services flagged `eager` (startup warmup for fast first paint). */
  public instantiateAll(): void {
    this.assertNotDisposed();
    for (const descriptor of this.descriptors.values()) {
      if (descriptor.eager) this.get(descriptor.id as ServiceId<unknown>);
    }
  }

  /** All instantiated service ids, in creation order. */
  public get instantiatedIds(): string[] {
    return [...this.instantiationOrder];
  }

  /**
   * Dispose every constructed service in reverse creation order.
   * The registry becomes unusable afterwards.
   */
  public async disposeAll(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;

    const errors: unknown[] = [];
    for (let i = this.instantiationOrder.length - 1; i >= 0; i--) {
      const id = this.instantiationOrder[i]!;
      const instance = this.instances.get(id);
      this.instances.delete(id);
      if (isDisposable(instance)) {
        try {
          await instance.dispose();
        } catch (err) {
          errors.push(err);
        }
      }
    }
    this.descriptors.clear();
    this.instantiationOrder.length = 0;

    if (errors.length > 0) {
      throw new AggregateError(errors, 'One or more services failed to dispose');
    }
  }

  private assertNotDisposed(): void {
    if (this.disposed) {
      throw new Error('Service registry has been disposed');
    }
  }
}

/**
 * Define a typed service id. The phantom type keeps `get()`/`setInstance()`
 * calls type-safe without runtime overhead.
 *
 *   export const ITextBufferService = createServiceId<TextBufferService>('text-buffer');
 */
export function createServiceId<T>(name: string): ServiceId<T> {
  return name as ServiceId<T>;
}

/** Global registry singleton per logical runtime (renderer/main/TUI). */
const globalRegistryKey = '__lordServiceRegistry' as const;

export function getGlobalServiceRegistry(): LordServiceRegistry {
  const g = globalThis as Record<string, unknown>;
  if (!g[globalRegistryKey]) {
    g[globalRegistryKey] = new LordServiceRegistry();
  }
  return g[globalRegistryKey] as LordServiceRegistry;
}

/** Reset the global registry (tests only). */
export function resetGlobalServiceRegistry(): void {
  const g = globalThis as Record<string, unknown>;
  g[globalRegistryKey] = undefined;
}
