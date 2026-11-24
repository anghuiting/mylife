// 照片压缩（浏览器里用 canvas）：转成 JPEG，从大到小一步步试，到 250 KB 以下为止
// Firestore 单份文档上限 1 MB（base64 后），所以压完还超过 700 KB 就放弃；规则见 docs/2026-11-23-journal-design.md

const STEPS: [number, number][] = [[1600, 0.8], [1600, 0.7], [1600, 0.6], [1600, 0.5], [1200, 0.6], [900, 0.6]] // [长边, 质量]
const TARGET = 250_000
const LIMIT = 700_000

const bytesOf = (dataUrl: string) => Math.floor(((dataUrl.length - dataUrl.indexOf(',') - 1) * 3) / 4)

// 选第一个够小的；都不够小但没超过上限就用最后一个；超过上限返回 null
export function chooseStep(sizes: number[], target: number, limit: number) {
  const i = sizes.findIndex((s) => s <= target)
  if (i >= 0) return i
  return sizes.length && sizes[sizes.length - 1] <= limit ? sizes.length - 1 : null
}

const THUMB = 320

function drawScaled(c: HTMLCanvasElement, img: ImageBitmap, maxSide: number) {
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
  c.width = Math.round(img.width * scale)
  c.height = Math.round(img.height * scale)
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff' // 透明的 PNG 转 JPEG 时不会变黑
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(img, 0, 0, c.width, c.height)
}

export async function compressImage(file: File) {
  const img = await createImageBitmap(file)
  const c = document.createElement('canvas') // 只用一个 canvas，iPhone 对 canvas 内存有限制
  const draw = (maxSide: number) => drawScaled(c, img, maxSide)
  try {
    const urls: string[] = []
    let side = 0
    for (const [maxSide, q] of STEPS) {
      if (maxSide !== side) draw((side = maxSide))
      urls.push(c.toDataURL('image/jpeg', q))
      if (bytesOf(urls[urls.length - 1]) <= TARGET) break
    }
    const i = chooseStep(urls.map(bytesOf), TARGET, LIMIT)
    if (i === null) throw new Error('照片太大')
    draw(THUMB)
    const thumb = c.toDataURL('image/jpeg', 0.7)
    return { full: urls[i], thumb, bytes: bytesOf(urls[i]) }
  } finally {
    img.close()
    c.width = c.height = 0
  }
}

// 从大图重新做小图（恢复照片备份时用，备份里只有大图）
export async function thumbOf(full: string) {
  const img = await createImageBitmap(await (await fetch(full)).blob())
  const c = document.createElement('canvas')
  try {
    drawScaled(c, img, THUMB)
    return c.toDataURL('image/jpeg', 0.7)
  } finally {
    img.close()
    c.width = c.height = 0
  }
}
