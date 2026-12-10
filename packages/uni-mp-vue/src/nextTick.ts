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

  const callbacks = ctx.__next_tick_callbacks as Array<() => void> | undefined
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

export function cancelPendingNextTick(instance: ComponentInternalInstance) {
  pendingMPInstances.delete(instance)
  instance.ctx.__next_tick_pending = false
  // The stopped scope prevents queued callbacks from touching the old view.
  flushCallbacks(instance)
}

/**
 * 小程序nextTick会等待setData
 * setData在页面或组件销毁时可能不触发回调
 * 当前在页面或组件销毁时执行cancelPendingNextTick，兑现已经挂起的 Promise
 */
export function nextTick(
  instance: ComponentInternalInstance,
  fn?: () => void,
): Promise<void | ComponentInternalInstance['proxy']> {
  if (!instance.scope.active) {
    return nextVueTick()
  }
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
    return nextVueTick(
      fn &&
        (() => {
          if (instance.scope.active) {
            return fn.call(instance.proxy)
          }
        }),
    )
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
  const callbacks = (ctx.__next_tick_callbacks ||= []) as Array<() => void>
  return new Promise(resolve => {
    callbacks.push(() => {
      if (!fn) {
        resolve(instance.proxy)
        return
      }
      try {
        if (instance.scope.active) {
          callWithErrorHandling(
            fn.bind(instance.proxy),
            instance,
            ErrorCodes.SCHEDULER,
          )
        }
      } finally {
        resolve()
      }
    })
  })
}
