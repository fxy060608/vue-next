import {
  type ComponentInternalInstance,
  ErrorCodes,
  callWithErrorHandling,
  nextTick as nextVueTick,
} from '@vue/runtime-core'

import { type Awaited, NOOP } from '@vue/shared'

import { queue } from '../../runtime-core/src/scheduler'

import type { MPInstance } from './patch'

function hasComponentEffect(instance: ComponentInternalInstance) {
  return queue.includes(instance.update)
}

export const pendingMPInstances = new Set<ComponentInternalInstance>()

export function nextTickMP<T = void, R = void>(
  this: T,
  fn?: (this: T) => R,
): Promise<Awaited<R>> {
  // Render first so ref callbacks are queued before the public nextTick waiter.
  const promise = nextVueTick()
    .then(() =>
      Promise.all(
        Array.from(pendingMPInstances, instance => nextTick(instance)),
      ),
    )
    .then(NOOP)
  return (fn ? promise.then(this ? fn.bind(this) : fn) : promise) as Promise<
    Awaited<R>
  >
}

export function flushCallbacks(instance: ComponentInternalInstance) {
  const ctx = instance.ctx

  const callbacks = ctx.__next_tick_callbacks as Function[]
  if (callbacks && callbacks.length) {
    if (process.env.UNI_DEBUG) {
      const mpInstance = ctx.$scope as MPInstance
      /* eslint-disable-next-line no-console */
      console.log(
        'uni-app:[' +
          +new Date() +
          '][' +
          (mpInstance.is || mpInstance.route) +
          '][' +
          instance.uid +
          ']:flushCallbacks[' +
          callbacks.length +
          ']',
      )
    }
    const copies = callbacks.slice(0)
    callbacks.length = 0
    for (let i = 0; i < copies.length; i++) {
      copies[i]()
    }
  }
}

export function nextTick(
  instance: ComponentInternalInstance,
  fn?: () => void,
): Promise<void> {
  const ctx = instance.ctx
  if (!ctx.__next_tick_pending && !hasComponentEffect(instance)) {
    if (process.env.UNI_DEBUG) {
      const mpInstance = ctx.$scope as MPInstance
      /* eslint-disable-next-line no-console */
      console.log(
        'uni-app:[' +
          +new Date() +
          '][' +
          (mpInstance.is || mpInstance.route) +
          '][' +
          instance.uid +
          ']:nextVueTick',
      )
    }
    return nextVueTick(fn && fn.bind(instance.proxy))
  }
  if (process.env.UNI_DEBUG) {
    const mpInstance = ctx.$scope as MPInstance
    /* eslint-disable-next-line no-console */
    console.log(
      'uni-app:[' +
        +new Date() +
        '][' +
        (mpInstance.is || mpInstance.route) +
        '][' +
        instance.uid +
        ']:nextMPTick',
    )
  }
  let _resolve: any
  if (!ctx.__next_tick_callbacks) {
    ctx.__next_tick_callbacks = []
  }
  ;(ctx.__next_tick_callbacks as Function[]).push(() => {
    if (fn) {
      callWithErrorHandling(
        fn.bind(instance.proxy),
        instance,
        ErrorCodes.SCHEDULER,
      )
    } else if (_resolve) {
      _resolve(instance.proxy)
    }
  })
  return new Promise(resolve => {
    _resolve = resolve
  })
}
