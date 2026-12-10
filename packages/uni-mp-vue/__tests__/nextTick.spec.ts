import { type ComponentPublicInstance, createVNode } from '@vue/runtime-core'
import { nextTickMP } from '../src/nextTick'
import {
  type CreateComponentOptions,
  MPType,
  createVueApp,
} from '../src/renderer'

vi.mock('@dcloudio/uni-shared', () => ({
  getValueByDataPath: vi.fn(),
  isRootHook: () => false,
}))
vi.stubGlobal('__VUE_CREATED_DEFERRED__', false)
vi.stubGlobal('__X__', true)
vi.stubGlobal('__X_STYLE_ISOLATION__', false)

type AppInstance = ComponentPublicInstance & {
  $createComponent: (
    vnode: ReturnType<typeof createVNode>,
    options: CreateComponentOptions,
  ) => ComponentPublicInstance
  $destroyComponent: (component: ComponentPublicInstance) => void
}

function mountPage(app: AppInstance) {
  const scope = {
    data: {},
    setData: vi.fn((_data, _ack: () => void) => {}),
  }
  const vm = app.$createComponent(createVNode({ render: () => ({}) }), {
    mpType: MPType.PAGE,
    mpInstance: scope,
    slots: [],
    props: null,
    parentComponent: null,
    onBeforeSetup(instance) {
      instance.ctx.mpType = MPType.PAGE
      instance.ctx.$scope = scope
    },
  })
  expect(scope.setData).toHaveBeenCalledTimes(1)
  return { vm, ack: scope.setData.mock.calls[0][1] }
}

const flushPromises = () => new Promise<void>(resolve => setImmediate(resolve))

test('unmount releases existing and future nextTick waits for a lost setData callback', async () => {
  const app = createVueApp({})
  app.config.globalProperties.$applyOptions = vi.fn()
  app.config.globalProperties.pruneComponentPropsCache = vi.fn()
  const root = app.mount(null) as AppInstance
  const pageA = mountPage(root)
  const oldViewCallback = vi.fn()
  const instanceTickDone = vi.fn()
  const instanceCallbackDone = vi.fn()
  const oldTickDone = vi.fn()
  pageA.vm.$nextTick().then(instanceTickDone)
  pageA.vm.$nextTick(oldViewCallback).then(instanceCallbackDone)
  nextTickMP().then(oldTickDone)
  await flushPromises()
  expect(oldTickDone).not.toHaveBeenCalled()

  root.$destroyComponent(pageA.vm)
  const pageB = mountPage(root)
  const newTickDone = vi.fn()
  nextTickMP().then(newTickDone)
  await flushPromises()
  expect(oldTickDone).toHaveBeenCalledTimes(1)
  expect(instanceTickDone).toHaveBeenCalledTimes(1)
  expect(instanceCallbackDone).toHaveBeenCalledTimes(1)
  expect(oldViewCallback).not.toHaveBeenCalled()
  expect(newTickDone).not.toHaveBeenCalled()

  pageA.ack()
  await flushPromises()
  expect(oldViewCallback).not.toHaveBeenCalled()
  expect(newTickDone).not.toHaveBeenCalled()

  pageB.ack()
  await flushPromises()
  expect(newTickDone).toHaveBeenCalledTimes(1)
  root.$destroyComponent(pageB.vm)
})
