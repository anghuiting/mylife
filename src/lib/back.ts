// 手机返回键：打开面板或进入模块时加一层浏览器历史，按返回时执行最上面那层（关面板 / 回首页）
// 用按钮关掉时自己 back() 拿掉那层，并忽略接着来的那次 popstate
type History = { pushState: (state: unknown, unused: string) => void; back: () => void }

export function createBackStack(history: History) {
  const stack: { onBack: () => void }[] = []
  let ignore = 0
  return {
    // 返回 release：不是按返回键关掉时调用（已经按返回键拿掉的话什么都不做）
    push(onBack: () => void) {
      const entry = { onBack }
      stack.push(entry)
      history.pushState({ mylife: stack.length }, '')
      return () => {
        const i = stack.indexOf(entry)
        if (i < 0) return
        stack.splice(i, 1)
        ignore++
        history.back()
      }
    },
    // 浏览器的 popstate
    pop() {
      if (ignore) {
        ignore--
        return
      }
      stack.pop()?.onBack()
    },
    get size() {
      return stack.length
    },
  }
}
