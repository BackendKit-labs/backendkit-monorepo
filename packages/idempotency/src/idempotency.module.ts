import { DynamicModule, InjectionToken, Module, OptionalFactoryDependency, Provider } from '@nestjs/common';
import { APP_INTERCEPTOR, Reflector }        from '@nestjs/core';

import { IDEMPOTENCY_OPTIONS, IDEMPOTENCY_STORE } from './idempotency.constants.js';
import { IdempotencyInterceptor }                  from './interceptors/idempotency.interceptor.js';
import { InMemoryIdempotencyStore }                from './store/in-memory.store.js';
import type { IdempotencyStore } from './store/idempotency-store.interface.js';
import type {
  IdempotencyModuleAsyncOptions,
  IdempotencyModuleOptions,
  IdempotencyOptionsFactory,
} from './idempotency.types.js';

type InjectionTokens = (InjectionToken | OptionalFactoryDependency)[];

/** The store comes from the module options (`store`), so forRootAsync can build it from injected clients. */
const storeProvider: Provider = {
  provide:    IDEMPOTENCY_STORE,
  useFactory: (opts: IdempotencyModuleOptions): IdempotencyStore => opts.store ?? new InMemoryIdempotencyStore(),
  inject:     [IDEMPOTENCY_OPTIONS],
};

@Module({})
export class IdempotencyModule {
  static forRoot(options: IdempotencyModuleOptions = {}): DynamicModule {
    return {
      global:    true,
      module:    IdempotencyModule,
      providers: [
        { provide: IDEMPOTENCY_OPTIONS, useValue: options },
        storeProvider,
        { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
        Reflector,
      ],
      exports: [IDEMPOTENCY_STORE],
    };
  }

  static forRootAsync(asyncOptions: IdempotencyModuleAsyncOptions): DynamicModule {
    const optionsProvider: Provider = asyncOptions.useFactory
      ? {
          provide:    IDEMPOTENCY_OPTIONS,
          useFactory: asyncOptions.useFactory as (...args: unknown[]) => IdempotencyModuleOptions,
          inject:     (asyncOptions.inject ?? []) as InjectionTokens,
        }
      : {
          provide:  IDEMPOTENCY_OPTIONS,
          useFactory(factory: IdempotencyOptionsFactory) {
            return factory.createIdempotencyOptions();
          },
          inject: [asyncOptions.useExisting ?? asyncOptions.useClass!],
        };

    return {
      global:  true,
      module:  IdempotencyModule,
      imports: asyncOptions.imports ?? [],
      providers: [
        optionsProvider,
        storeProvider,
        { provide: APP_INTERCEPTOR, useClass: IdempotencyInterceptor },
      ],
      exports: [IDEMPOTENCY_STORE],
    };
  }
}
