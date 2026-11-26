import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { registerSW } from 'virtual:pwa-register'
import App from './App'
import './index.css'
import { applyCachedTheme } from './store/appearance'

// iPhone 的 Safari 要有 touchstart 监听，按下去时 :active 的样式才会出现（按钮按下变深）
document.addEventListener('touchstart', () => {}, { passive: true })

// 有新版时自动换：打开 App、从背景切回来时看有没有新版，有的话下载好就自动刷新一次（不用关两次 App 才换到新版）
registerSW({
  immediate: true,
  onRegisteredSW(_, r) {
    if (r) document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && r.update().catch(() => {}))
  },
})

// 先用这台设备记的主题颜色（设定从资料库读到之前），不会先闪一下紫色
applyCachedTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
