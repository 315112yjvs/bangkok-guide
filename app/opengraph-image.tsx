import { ImageResponse } from 'next/og'
import { readFileSync, existsSync } from 'fs'
import { join } from 'path'
import { buildHome } from '@/lib/home'

export const alt = '曼谷人 BKK LOCAL｜找曼谷人自己會去的店'
export const size = { width: 1200, height: 630 }
export const contentType = 'image/png'
export const revalidate = 3600

// 首頁分享圖：Hero 那張照片（本週精選第一名，沒有就用最新影片那間）＋站名，分享到 LINE／IG 一眼認得
async function loadHeroPhoto(ref: string | null): Promise<string | null> {
  if (!ref) return null
  try {
    if (ref.startsWith('/')) {
      const local = join(process.cwd(), 'public', ref)
      if (existsSync(local)) {
        const ext = ref.toLowerCase().endsWith('.png') ? 'png' : ref.toLowerCase().endsWith('.webp') ? 'webp' : 'jpeg'
        return `data:image/${ext};base64,${readFileSync(local).toString('base64')}`
      }
    }
    // Google 照片走自家 /api/photo 代理，與全站共用 CDN 快取
    const url = ref.startsWith('places/')
      ? `https://www.bkk-local.com/api/photo?ref=${encodeURIComponent(ref)}&w=1200`
      : ref.startsWith('/') ? `https://www.bkk-local.com${ref}` : ref
    const res = await fetch(url, { headers: { Referer: 'https://www.bkk-local.com/' } })
    if (!res.ok) return null
    const ct = res.headers.get('content-type') ?? 'image/jpeg'
    return `data:${ct};base64,${Buffer.from(await res.arrayBuffer()).toString('base64')}`
  } catch {
    return null
  }
}

export default async function Image() {
  const home = buildHome()
  const photo = (await loadHeroPhoto(home.heroPhoto)) ??
    `data:image/jpeg;base64,${readFileSync(join(process.cwd(), 'public/hero-bangkok.jpg')).toString('base64')}`
  const font = readFileSync(join(process.cwd(), 'public/fonts/og-openhuninn.woff'))
  const logo = `data:image/png;base64,${readFileSync(join(process.cwd(), 'public/logo-circle.png')).toString('base64')}`

  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', position: 'relative', fontFamily: 'OpenHuninn', background: '#3d4aae' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photo} alt="" width={1200} height={630} style={{ position: 'absolute', left: 0, top: 0, width: 1200, height: 630, objectFit: 'cover' }} />
        <div
          style={{
            position: 'absolute', left: 0, top: 0, width: 1200, height: 630, display: 'flex',
            backgroundImage: 'linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.25) 60%, rgba(0,0,0,0.35) 100%)',
          }}
        />
        <div style={{ position: 'absolute', left: 64, right: 64, bottom: 56, display: 'flex', flexDirection: 'column' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 22, marginBottom: 22 }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logo} alt="" width={96} height={96} style={{ width: 96, height: 96, borderRadius: 48 }} />
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'flex', color: 'white', fontSize: 64, lineHeight: 1 }}>曼谷人</div>
              <div style={{ display: 'flex', color: 'rgba(255,255,255,0.75)', fontSize: 26, letterSpacing: 8, marginTop: 10 }}>BKK LOCAL</div>
            </div>
          </div>
          <div style={{ display: 'flex', color: 'white', fontSize: 52, lineHeight: 1.2 }}>找曼谷人自己會去的店</div>
          <div style={{ display: 'flex', color: 'rgba(255,255,255,0.8)', fontSize: 28, marginTop: 12 }}>
            住在曼谷的台灣人，每週更新 · Where Bangkok locals actually go
          </div>
        </div>
      </div>
    ),
    { ...size, fonts: [{ name: 'OpenHuninn', data: font, style: 'normal', weight: 400 }] },
  )
}
