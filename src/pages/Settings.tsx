import { signOut } from 'firebase/auth'
import { useState } from 'react'
import { auth } from '../firebase'
import { moveModule } from '../lib/modules'
import { THEMES, type DarkPref, type ThemeId } from '../lib/themes'
import { shown } from '../lib/trash'
import { exportData, exportJournalPhotos, saveAppearance, saveHomeOrder, useAppearanceChoice, useHealth, useHomeOrder, useTrash } from '../store'
import type { Page, Target } from '../types'
import { chip, heading, label, Section } from '../ui'
import RestoreSheet from './RestoreSheet'
import TrashSheet from './TrashSheet'

// 设置：主题颜色、深色模式、首页模块顺序，加上原本在首页最下面的备份、回收站、帐号（规则见 docs/2026-11-25-polish-themes-design.md 第 2 节）
const DARK: [DarkPref, string][] = [['auto', '跟着手机'], ['light', '浅色'], ['dark', '深色']]

// 每个主题的样子：主色（缤纷是五张色卡转一圈）
const swatch = (id: ThemeId) => {
  const t = THEMES[id]
  return t.tiles ? `conic-gradient(${t.tiles.light.join(',')})` : t.light.lav
}

export default function Settings({ email, onJump }: { email: string; onJump: (p: Exclude<Page, 'home'>, t: Target) => void }) {
  const { theme, dark } = useAppearanceChoice()
  const order = useHomeOrder()
  const trash = useTrash()
  const health = useHealth()
  const [exporting, setExporting] = useState(false)
  const [restoring, setRestoring] = useState(false)
  const [binOpen, setBinOpen] = useState(false)
  const binned = trash ? shown(trash.rows).length : null
  const ids = order.map((m) => m.id)
  const link = 'flex w-full items-center gap-3 py-3 text-left text-sm active:opacity-60 disabled:opacity-50'

  return (
    <>
      <header className="pt-10">
        <p className={label}>SETTINGS</p>
        <h1 className="mt-1 font-title text-5xl">设置</h1>
      </header>

      <section className="mt-6">
        <h2 className={heading + ' mb-2 px-1'}>主题颜色</h2>
        <div className="grid grid-cols-4 gap-2">
          {(Object.keys(THEMES) as ThemeId[]).map((id) => (
            <button key={id} aria-pressed={theme === id} className={`flex flex-col items-center gap-1.5 rounded-2xl py-2.5 text-sm ${theme === id ? 'bg-paper shadow-soft' : ''}`} onClick={() => saveAppearance({ theme: id })}>
              <span className={`size-9 rounded-full border border-line ${theme === id ? 'ring-2 ring-lav-edge ring-offset-2 ring-offset-paper' : ''}`} style={{ background: swatch(id) }} />
              {THEMES[id].name}
            </button>
          ))}
        </div>
      </section>

      <section className="mt-6">
        <h2 className={heading + ' mb-2 px-1'}>深色模式</h2>
        <div className="flex flex-wrap gap-2">
          {DARK.map(([v, name]) => <button key={v} aria-pressed={dark === v} className={chip(dark === v)} onClick={() => saveAppearance({ dark: v })}>{name}</button>)}
        </div>
        {dark === 'auto' && <p className="mt-2 px-1 text-xs text-muted">手机切到深色时，App 也跟着变深色。</p>}
      </section>

      <Section title="首页的模块顺序">
        {order.map((m, i) => (
          <li key={m.id} className="flex items-center gap-3 py-1.5 text-sm">
            <span className="w-6 text-center text-lg">{m.emoji}</span>
            <span className="min-w-0 flex-1">{m.name}</span>
            <button aria-label={`上移 ${m.name}`} disabled={i === 0} className="grid size-10 place-items-center rounded-full text-lav-deep disabled:opacity-25" onClick={() => saveHomeOrder(moveModule(ids, m.id, -1))}>↑</button>
            <button aria-label={`下移 ${m.name}`} disabled={i === order.length - 1} className="grid size-10 place-items-center rounded-full text-lav-deep disabled:opacity-25" onClick={() => saveHomeOrder(moveModule(ids, m.id, 1))}>↓</button>
          </li>
        ))}
      </Section>
      <button className="mt-2 px-1 text-sm text-lav-deep" onClick={() => saveHomeOrder(null)}>恢复原本的顺序</button>

      <Section title="资料">
        <li><button className={link} onClick={exportData}>💾 导出数据（备份成文件）</button></li>
        <li>
          <button className={link} disabled={exporting} onClick={() => { setExporting(true); exportJournalPhotos().finally(() => setExporting(false)) }}>
            🖼️ {exporting ? '导出中…' : '导出照片（日记和收藏，单独一个文件）'}
          </button>
        </li>
        <li><button className={link} onClick={() => setRestoring(true)}>↩️ 从备份恢复<span className="ml-auto text-xs text-muted">要连网</span></button></li>
        <li><button className={link} onClick={() => setBinOpen(true)}>🗑️ 回收站{binned ? ` · ${binned} 项` : ''}</button></li>
        <li><button className={link} onClick={() => onJump('health', {})}>🩺 资料健康{health?.issues.length ? ` · ${health.issues.length} 项建议` : ''}</button></li>
      </Section>

      <Section title="帐号">
        <li className="py-3 text-sm text-muted">已登录：{email}</li>
        <li><button className={link} onClick={() => signOut(auth)}>退出登录</button></li>
      </Section>

      {restoring && <RestoreSheet onClose={() => setRestoring(false)} />}
      {binOpen && <TrashSheet onClose={() => setBinOpen(false)} />}
    </>
  )
}
