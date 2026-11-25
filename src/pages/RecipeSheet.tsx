import { useMemo, useState } from 'react'
import { categoriesOf, DIFFICULTIES, parseQtyText, parseRecipeText, qtyText, STATUSES, tagsOf } from '../lib/recipes'
import { compressImage } from '../lib/photo'
import { sameValue } from '../lib/wellness'
import { deletePhotos, deleteRecipe, newId, savePhoto, saveRecipe } from '../store'
import type { Ingredient, Recipe } from '../types'
import { btn, chip, EmojiInput, Field, input, Sheet } from '../ui'
import { Thumb } from './Photos'

const MAX_PHOTOS = 6

// 编辑中的食材：数量先当文字（打得了 1/2、0.5），保存时才换成数字
type Row = Omit<Ingredient, 'qty'> & { qty: string; open: boolean }
// 数量显示成 ½ 这种；换回数字会差一点点的（例如 2.125）就照原本的数字写，免得没改也变了
function qtyField(q: number | null) {
  if (q === null) return ''
  const t = qtyText(q)
  return parseQtyText(t) === q ? t : String(q)
}
const toRow = (i: Ingredient): Row => ({ ...i, qty: qtyField(i.qty), open: !!(i.note || i.alt) })
const blankRow = (): Row => ({ id: newId(), name: '', qty: '', unit: '', note: '', alt: '', open: false })

type Pending = { id: string; full: string; thumb: string; bytes: number }

// 分钟、卡路里：空的是 null，不是数字也当 null
const num = (s: string) => (s.trim() && Number.isFinite(Number(s)) && Number(s) >= 0 ? Math.round(Number(s)) : null)

// 贴上整段文字：先分好食材和步骤，按「放进表单」才填进去（用户再检查）
function PasteSheet({ onUse, onClose }: { onUse: (r: ReturnType<typeof parseRecipeText>) => void; onClose: () => void }) {
  const [text, setText] = useState('')
  const r = useMemo(() => parseRecipeText(text), [text])
  return (
    <Sheet title="贴上食谱" onClose={onClose}>
      <p className="text-sm text-muted">从聊天、笔记、网页复制整段贴进来。「材料 / 食材」下面的当食材，「做法 / 步骤」下面的当步骤。</p>
      <textarea autoFocus className={input + ' mt-3 min-h-44 text-sm'} value={text} onChange={(e) => setText(e.target.value)} placeholder={'葱花煎蛋\n材料：\n鸡蛋 2个\n做法：\n1. 鸡蛋打散'} />
      {text.trim() && (
        <p className="mt-3 text-sm leading-relaxed text-muted">
          {r.name && <>菜名：{r.name}<br /></>}
          食材 {r.ingredients.length} 样{r.ingredients.length > 0 && `：${r.ingredients.slice(0, 4).map((i) => i.name).join('、')}${r.ingredients.length > 4 ? '…' : ''}`}
          <br />步骤 {r.steps.length} 步
        </p>
      )}
      <button className={btn + ' mt-5 w-full'} disabled={!r.ingredients.length && !r.steps.length} onClick={() => { onUse(r); onClose() }}>放进表单，再检查</button>
    </Sheet>
  )
}

// 新增 / 编辑食谱；all 是全部食谱（分类、标签的选项从这里来）
export default function RecipeSheet({ recipe, all, onClose }: { recipe: Recipe; all: Recipe[]; onClose: () => void }) {
  const [f, setF] = useState(recipe)
  const [rows, setRows] = useState(() => recipe.ingredients.map(toRow))
  const [steps, setSteps] = useState(recipe.steps)
  const [prep, setPrep] = useState(recipe.prep === null ? '' : String(recipe.prep))
  const [cook, setCook] = useState(recipe.cook === null ? '' : String(recipe.cook))
  const [kcal, setKcal] = useState(recipe.kcal === null ? '' : String(recipe.kcal))
  const [pending, setPending] = useState<Pending[]>([])
  const [removed, setRemoved] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [pasting, setPasting] = useState(false)
  const set = (p: Partial<Recipe>) => setF({ ...f, ...p })
  const setRow = (id: string, p: Partial<Row>) => setRows(rows.map((r) => (r.id === id ? { ...r, ...p } : r)))
  const badQty = rows.some((r) => parseQtyText(r.qty) === 'invalid')
  const ok = !!f.name.trim() && !busy && !badQty
  const count = f.photos.length + pending.length
  const cats = categoriesOf(all)
  const tags = tagsOf(all)

  // 存的时候：空的食材、步骤拿掉；数量换成数字
  const edited = (): Recipe => ({
    ...f,
    name: f.name.trim(), note: f.note.trim(), equipment: f.equipment.trim(), source: f.source.trim(),
    prep: num(prep), cook: num(cook), kcal: num(kcal),
    ingredients: rows.filter((r) => r.name.trim()).map(({ open: _, qty, ...r }) => ({ ...r, name: r.name.trim(), unit: r.unit.trim(), note: r.note.trim(), alt: r.alt.trim(), qty: parseQtyText(qty) as number | null })),
    steps: steps.map((s) => s.trim()).filter(Boolean),
  })
  const dirty = !sameValue(edited(), recipe) || pending.length > 0 || removed.length > 0

  async function addPhotos(files: FileList | null) {
    if (!files) return
    const room = MAX_PHOTOS - count
    if (files.length > room) alert(`每道最多 ${MAX_PHOTOS} 张，多出来的 ${files.length - room} 张没有加`)
    setBusy(true)
    const added: Pending[] = []
    for (const file of [...files].slice(0, room)) {
      try {
        added.push({ id: newId(), ...(await compressImage(file)) })
      } catch {
        alert('这张照片处理不了，换一张试试')
      }
    }
    setPending((p) => [...p, ...added])
    setBusy(false)
  }

  function removePhoto(id: string) {
    if (pending.some((p) => p.id === id)) setPending(pending.filter((p) => p.id !== id))
    else {
      setRemoved([...removed, id])
      set({ photos: f.photos.filter((p) => p.id !== id) })
    }
  }

  function pickNew(kind: 'category' | 'tag') {
    const name = prompt(kind === 'category' ? '新分类的名称' : '新标签')?.trim()
    if (!name) return
    if (kind === 'category') set({ category: name })
    else if (!f.tags.includes(name)) set({ tags: [...f.tags, name] })
  }

  function usePasted(r: ReturnType<typeof parseRecipeText>) {
    // 贴上的说明（第一个标题前面的字）接在备注后面
    set({ ...(r.name && !f.name.trim() ? { name: r.name } : {}), ...(r.note ? { note: [f.note.trim(), r.note].filter(Boolean).join('\n') } : {}) })
    setRows([...rows.filter((x) => x.name.trim()), ...r.ingredients.map(toRow)])
    setSteps([...steps.filter((s) => s.trim()), ...r.steps])
  }

  function moveStep(n: number) {
    const s = [...steps]
    ;[s[n - 1], s[n]] = [s[n], s[n - 1]]
    setSteps(s)
  }

  function close() {
    if (dirty && !confirm('还没保存，确定不要了吗？')) return
    onClose()
  }

  function save() {
    if (!ok) return
    if (!dirty) return onClose() // 没改什么就不写（也不会跑到列表最前面）
    for (const p of pending) savePhoto(p.id, p.full, p.thumb)
    deletePhotos(removed)
    const next = { ...edited(), photos: [...f.photos, ...pending.map(({ id, bytes }) => ({ id, bytes }))] }
    if (recipe.id) saveRecipe(next, recipe)
    else saveRecipe({ ...next, createdAt: Date.now() })
    onClose()
  }

  function remove() {
    if (!confirm('删除这道食谱？30 天内可以在首页「回收站」还原。')) return
    deleteRecipe(recipe.id)
    onClose()
  }

  return (
    <Sheet title={recipe.id ? '编辑食谱' : '新食谱'} onClose={close}>
      {!recipe.id && <button className={chip(false) + ' mb-4'} onClick={() => setPasting(true)}>📋 贴上文字，自动分好</button>}
      <div className="flex items-center gap-3">
        <EmojiInput value={f.emoji} onChange={(emoji) => set({ emoji })} />
        <input className={input + ' font-title text-xl'} value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="菜名" />
      </div>

      <Field name={`照片 · ${count}/${MAX_PHOTOS}（第一张是封面）`}>
        <div className="flex flex-wrap gap-2">
          {[...f.photos.map((p) => ({ id: p.id, src: undefined })), ...pending.map((p) => ({ id: p.id, src: p.thumb }))].map((p) => (
            <span key={p.id} className="relative">
              <Thumb id={p.id} src={p.src} size={64} />
              <button aria-label="移除照片" className="absolute -top-1.5 -right-1.5 grid size-6 place-items-center rounded-full bg-ink text-sm text-paper" onClick={() => removePhoto(p.id)}>×</button>
            </span>
          ))}
          {count < MAX_PHOTOS && (
            <label className="grid size-16 cursor-pointer place-items-center rounded-xl border-2 border-dashed border-lav-edge text-center text-xs text-lav-deep">
              {busy ? '处理中…' : <span>＋<br />加照片</span>}
              <input type="file" accept="image/*" multiple hidden onChange={(e) => { addPhotos(e.target.files); e.target.value = '' }} />
            </label>
          )}
        </div>
      </Field>

      <Field name="状态">
        <div className="flex flex-wrap gap-2">
          {STATUSES.map(([s, name]) => <button key={s} className={chip(f.status === s) + ' px-3!'} onClick={() => set({ status: s })}>{name}</button>)}
        </div>
      </Field>

      <Field name="分类">
        <div className="flex flex-wrap gap-2">
          {cats.map((c) => <button key={c} className={chip(f.category === c) + ' px-3!'} onClick={() => set({ category: f.category === c ? null : c })}>{c}</button>)}
          <button aria-label="新分类" className={chip(false) + ' px-3!'} onClick={() => pickNew('category')}>＋</button>
        </div>
      </Field>

      <Field name="标签">
        <div className="flex flex-wrap gap-2">
          {tags.map((t) => <button key={t} className={chip(f.tags.includes(t)) + ' px-3!'} onClick={() => set({ tags: f.tags.includes(t) ? f.tags.filter((x) => x !== t) : [...f.tags, t] })}>{t}</button>)}
          <button aria-label="新标签" className={chip(false) + ' px-3!'} onClick={() => pickNew('tag')}>＋</button>
        </div>
      </Field>

      <Field name="几人份 · 时间（分钟）">
        <div className="grid grid-cols-3 gap-2">
          <div className="flex items-center justify-between rounded-2xl border border-line bg-field px-1">
            <button aria-label="少一份" className="size-8 text-lg text-muted" onClick={() => set({ servings: Math.max(1, f.servings - 1) })}>−</button>
            <span className="tabular-nums">{f.servings}</span>
            <button aria-label="多一份" className="size-8 text-lg text-muted" onClick={() => set({ servings: f.servings + 1 })}>＋</button>
          </div>
          <input aria-label="准备几分钟" className={input + ' min-w-0 px-3!'} inputMode="numeric" value={prep} onChange={(e) => setPrep(e.target.value)} placeholder="准备" />
          <input aria-label="煮几分钟" className={input + ' min-w-0 px-3!'} inputMode="numeric" value={cook} onChange={(e) => setCook(e.target.value)} placeholder="煮" />
        </div>
      </Field>

      <Field name="难度">
        <div className="flex flex-wrap gap-2">
          {DIFFICULTIES.map(([d, name]) => <button key={d} className={chip(f.difficulty === d) + ' px-3!'} onClick={() => set({ difficulty: f.difficulty === d ? null : d })}>{name}</button>)}
        </div>
      </Field>

      <Field name="食材（数量空着就是「适量」，单位可以写「少许」）">
        <div className="grid gap-2">
          {rows.map((r) => (
            <div key={r.id} className="rounded-2xl border border-line bg-field p-1.5">
              <div className="flex gap-1.5">
                <input aria-label="食材名称" className={input + ' min-w-0 flex-1 px-3!'} value={r.name} onChange={(e) => setRow(r.id, { name: e.target.value })} placeholder="名称" />
                <input aria-label="数量" className={input + ` w-14 shrink-0 px-2! ${parseQtyText(r.qty) === 'invalid' ? 'border-lav-deep' : ''}`} inputMode="decimal" value={r.qty} onChange={(e) => setRow(r.id, { qty: e.target.value })} placeholder="数量" />
                <input aria-label="单位" className={input + ' w-14 shrink-0 px-2!'} value={r.unit} onChange={(e) => setRow(r.id, { unit: e.target.value })} placeholder="单位" />
                <button aria-label="更多" className="w-7 shrink-0 text-muted" onClick={() => setRow(r.id, { open: !r.open })}>⋯</button>
              </div>
              {r.open && (
                <div className="mt-1.5 grid gap-1.5">
                  <input aria-label="备注" className={input + ' px-3! text-sm'} value={r.note} onChange={(e) => setRow(r.id, { note: e.target.value })} placeholder="备注，例如 切块" />
                  <input aria-label="可以换成" className={input + ' px-3! text-sm'} value={r.alt} onChange={(e) => setRow(r.id, { alt: e.target.value })} placeholder="可以换成，例如 罐头番茄" />
                  <button className="justify-self-end px-2 text-xs text-muted" onClick={() => setRows(rows.filter((x) => x.id !== r.id))}>删除这样</button>
                </div>
              )}
            </div>
          ))}
        </div>
        {badQty && <p className="mt-1 text-xs text-muted">数量写数字，例如 2、0.5、1/2</p>}
        <button className="mt-2 text-sm text-lav-deep" onClick={() => setRows([...rows, blankRow()])}>＋ 加一样食材</button>
      </Field>

      <Field name="步骤">
        <div className="grid gap-2">
          {steps.map((s, n) => (
            <div key={n} className="flex items-start gap-2">
              <span className="mt-2.5 grid size-6 shrink-0 place-items-center rounded-full bg-lav-soft text-xs text-lav-deep">{n + 1}</span>
              <textarea aria-label={`第 ${n + 1} 步`} className={input + ' min-h-16 min-w-0 flex-1 px-3! text-sm'} value={s} onChange={(e) => setSteps(steps.map((x, i) => (i === n ? e.target.value : x)))} />
              <span className="flex shrink-0 flex-col">
                {n > 0 && <button aria-label="往上移" className="size-10 text-muted" onClick={() => moveStep(n)}>↑</button>}
                <button aria-label="删除这一步" className="size-10 text-muted" onClick={() => setSteps(steps.filter((_, i) => i !== n))}>×</button>
              </span>
            </div>
          ))}
        </div>
        <button className="mt-2 text-sm text-lav-deep" onClick={() => setSteps([...steps, ''])}>＋ 加一步</button>
      </Field>

      <Field name="厨具">
        <input className={input} value={f.equipment} onChange={(e) => set({ equipment: e.target.value })} placeholder="例如 平底锅、电饭锅（可以不写）" />
      </Field>
      <Field name="备注">
        <textarea className={input + ' min-h-20'} value={f.note} onChange={(e) => set({ note: e.target.value })} placeholder="自己的调整、小提醒" />
      </Field>
      <Field name="来源">
        <input className={input} value={f.source} onChange={(e) => set({ source: e.target.value })} placeholder="网址，或者「妈妈教的」" />
      </Field>
      <Field name="每份卡路里（可以不填）">
        <input className={input} inputMode="numeric" value={kcal} onChange={(e) => setKcal(e.target.value)} placeholder="例如 350" />
      </Field>

      <div className="mt-6 flex items-center gap-4">
        {recipe.id && <button className="text-sm text-muted" onClick={remove}>删除</button>}
        <button className={btn + ' flex-1'} disabled={!ok} onClick={save}>保存</button>
      </div>
      {pasting && <PasteSheet onUse={usePasted} onClose={() => setPasting(false)} />}
    </Sheet>
  )
}
