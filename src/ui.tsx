import { useEffect, useState, type ReactNode } from 'react'
import { todayISO } from './lib/dates'

export const card = 'rounded-3xl bg-paper shadow-soft'
// 输入框字号至少 16px，否则 iPhone 会自动放大页面
export const input = 'w-full rounded-2xl border border-line bg-white/70 px-4 py-2.5 text-base outline-none focus:border-lav'
export const btn = 'rounded-full bg-lav-deep px-6 py-2.5 text-white active:opacity-80 disabled:opacity-50'
export const chip = (on: boolean) =>
  `shrink-0 rounded-full px-4 py-1.5 text-sm ${on ? 'bg-lav text-white' : 'bg-paper text-muted shadow-soft'}`
export const label = 'text-xs tracking-[0.25em] text-muted'

// 从底部弹出的面板（电脑上居中）
export function Sheet({ title, onClose, children }: { title?: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="fixed inset-0 z-20 flex items-end justify-center bg-ink/20 sm:items-center" onClick={onClose}>
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[85dvh] w-full max-w-xl overflow-y-auto rounded-t-[28px] bg-paper p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:rounded-[28px]"
      >
        {title && <h2 className="mb-4 font-serif text-2xl">{title}</h2>}
        {children}
      </div>
    </div>
  )
}

// App 一直开着过了午夜，回到前台时更新"今天"
export function useToday() {
  const [today, setToday] = useState(todayISO)
  useEffect(() => {
    const on = () => setToday(todayISO())
    document.addEventListener('visibilitychange', on)
    return () => document.removeEventListener('visibilitychange', on)
  }, [])
  return today
}

export function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="mt-6">
      {title && <h2 className={label + ' mb-2 px-1'}>{title}</h2>}
      <ul className={card + ' divide-y divide-line px-5'}>{children}</ul>
    </section>
  )
}
