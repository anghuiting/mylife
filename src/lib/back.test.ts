import { describe, expect, it } from 'vitest'
import { createBackStack } from './back'

// 假的浏览器历史：back() 之后浏览器会发 popstate，这里直接调 pop 模拟
function setup() {
  const log: string[] = []
  const h = { pushState: () => log.push('push'), back: () => (log.push('back'), s.pop()) }
  const s = createBackStack(h)
  return { s, log }
}

describe('createBackStack', () => {
  it('按返回执行最上面那层，一层套一层', () => {
    const { s } = setup()
    const closed: string[] = []
    s.push(() => closed.push('page'))
    s.push(() => closed.push('sheet'))
    s.pop()
    expect(closed).toEqual(['sheet'])
    s.pop()
    expect(closed).toEqual(['sheet', 'page'])
    s.pop() // 没有了：什么都不做（浏览器自己离开）
    expect(s.size).toBe(0)
  })

  it('用按钮关掉：自己 back() 拿掉那层，接着来的 popstate 不会关掉下面那层', () => {
    const { s, log } = setup()
    const closed: string[] = []
    s.push(() => closed.push('page'))
    const release = s.push(() => closed.push('sheet'))
    release()
    expect(log).toEqual(['push', 'push', 'back'])
    expect(closed).toEqual([])
    expect(s.size).toBe(1)
    s.pop()
    expect(closed).toEqual(['page'])
  })

  it('按返回关掉以后再 release 什么都不做', () => {
    const { s, log } = setup()
    const release = s.push(() => {})
    s.pop()
    release()
    expect(log).toEqual(['push'])
  })
})
