import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './index.css'
import { applyCachedTheme } from './store/appearance'

// iPhone 的 Safari 要有 touchstart 监听，按下去时 :active 的样式才会出现（按钮按下变深）
document.addEventListener('touchstart', () => {}, { passive: true })

// 先用这台设备记的主题颜色（设定从资料库读到之前），不会先闪一下紫色
applyCachedTheme()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
