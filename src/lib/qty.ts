type Item = { name: string; qty: number | null; unit: string }

const round2 = (n: number) => Math.round(n * 100) / 100

// 只换算显示用的数量，原菜谱数据不变
export function scaleQty(qty: number | null, from: number, to: number): number | null {
  return qty == null ? null : round2((qty * to) / from)
}

export function formatQty(qty: number | null): string {
  return qty == null ? '' : String(round2(qty))
}

const key = (i: Item) => `${i.name.trim().toLowerCase()}|${i.unit.trim().toLowerCase()}`

// 名称和单位都相同才合并；一方没写数量时不合并，避免算出错误的总量
export function mergeItems<T extends Item>(items: T[]): T[] {
  const out: T[] = []
  for (const it of items) {
    const hit = out.find((o) => key(o) === key(it) && (o.qty == null) === (it.qty == null))
    if (!hit) out.push({ ...it, name: it.name.trim(), unit: it.unit.trim() })
    else if (hit.qty != null && it.qty != null) hit.qty = round2(hit.qty + it.qty)
  }
  return out
}
