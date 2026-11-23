// 照片压缩（浏览器里用 canvas）：长边缩到 maxSide，转成 JPEG
// 大图超过 250 KB 就降低质量再压（0.8 → 0.5）；规则见 docs/2026-11-23-journal-design.md

const bytesOf = (dataUrl: string) => Math.floor(((dataUrl.length - dataUrl.indexOf(',') - 1) * 3) / 4)

function draw(img: ImageBitmap, maxSide: number, quality: number) {
  const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * scale)
  c.height = Math.round(img.height * scale)
  const ctx = c.getContext('2d')!
  ctx.fillStyle = '#fff' // 透明的 PNG 转 JPEG 时不会变黑
  ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', quality)
}

export async function compressImage(file: File) {
  const img = await createImageBitmap(file)
  let q = 0.8
  let full = draw(img, 1600, q)
  while (bytesOf(full) > 250_000 && q > 0.5) {
    q = Math.round((q - 0.1) * 10) / 10
    full = draw(img, 1600, q)
  }
  const thumb = draw(img, 320, 0.7)
  img.close()
  return { full, thumb, bytes: bytesOf(full) }
}
