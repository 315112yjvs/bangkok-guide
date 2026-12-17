import type { Metadata } from 'next'
import Link from 'next/link'
import { readCardLocations } from '@/lib/data'
import { CATEGORY_META, listAreas } from '@/lib/collections'
import { THEMES } from '@/lib/themes'
import { readDiary } from '@/lib/diary'
import { PublicHomepage } from './PublicHomepage'
import { JsonLd } from '@/components/JsonLd'
import { siteJsonLd } from '@/lib/jsonLd'
import { buildHome } from '@/lib/home'

export const revalidate = 3600

const HOME_TITLE = '曼谷人 BKK LOCAL｜找曼谷人自己會去的店（美食・咖啡廳・私藏景點）'
const HOME_DESC = '找曼谷人自己會去的店。住在曼谷的台灣人每週更新曼谷人在瘋什麼：本週話題、影片實拍的店、一日路線，美食、咖啡廳與私藏景點。Where Bangkok locals actually go.'

export const metadata: Metadata = {
  title: { absolute: HOME_TITLE },
  description: HOME_DESC,
  alternates: { canonical: '/' },
  openGraph: { title: HOME_TITLE, description: HOME_DESC, url: 'https://www.bkk-local.com', siteName: '曼谷人', locale: 'zh_TW', type: 'website' },
  twitter: { card: 'summary_large_image', title: HOME_TITLE, description: HOME_DESC },
}

export default function Page() {
  const locations = readCardLocations()
  const areas = listAreas(locations)
  const featured = locations.slice(0, 36)
  const home = buildHome(locations)
  // 首頁只帶分區畫面上的店；完整清單由 /cards.json 在需要時載入
  const firstIds = new Set([...home.weekly, ...home.filmed, ...home.gems.slice(0, 12), ...home.classics.slice(0, 12)])
  const initialLocations = locations.filter((l) => firstIds.has(l.id))
  const counts: Record<string, number> = { all: locations.length }
  for (const l of locations) counts[l.category] = (counts[l.category] ?? 0) + 1

  return (
    <>
      <JsonLd data={siteJsonLd()} />
      <PublicHomepage initialLocations={initialLocations} home={home} counts={counts} areaNames={areas.map((a) => a.area)} diary={readDiary().slice(0, 6)} />

      {/* SEO: server-rendered content + internal links. Visually hidden so the
          app design is untouched, but gives crawlers real text and a link graph
          that the client-only homepage otherwise lacks. */}
      <section className="sr-only">
        {/* 首頁的 h1 在 Hero（找曼谷人自己會去的店），這裡不再放第二個 h1 */}
        <p>曼谷人 BKK LOCAL：住在曼谷的人推薦的在地私藏景點、美食與咖啡廳</p>
        <p>
          曼谷人自己會去的地方。住在曼谷的人精選的美食、咖啡廳、拜拜指南與一日路線，
          從社群上正熱門的新店到在地人才知道的隱藏巷弄，幫你避開觀光客陷阱，玩到真正有趣的曼谷。
        </p>

        <nav aria-label="依分類瀏覽">
          <h2>依分類瀏覽</h2>
          <ul>
            {Object.values(CATEGORY_META).map((c) => (
              <li key={c.slug}><Link href={`/category/${c.slug}`}>{c.h1Zh}</Link></li>
            ))}
          </ul>
        </nav>

        <nav aria-label="主題玩法">
          <h2>主題玩法</h2>
          <ul>
            {THEMES.map((t) => (
              <li key={t.slug}><Link href={`/theme/${t.slug}`}>{t.h1Zh}</Link></li>
            ))}
          </ul>
        </nav>

        <p><Link href="/diary">曼谷日記</Link></p>

        {areas.length > 0 && (
          <nav aria-label="依區域瀏覽">
            <h2>依區域瀏覽美食咖啡廳推薦</h2>
            <ul>
              {areas.map((a) => (
                <li key={a.slug}><Link href={`/area/${a.slug}`}>{a.area}</Link></li>
              ))}
            </ul>
          </nav>
        )}

        <nav aria-label="精選地點">
          <h2>精選地點</h2>
          <ul>
            {featured.map((l) => (
              <li key={l.id}>
                <Link href={`/location/${l.slug ?? l.id}`}>{l.name_zh}（{l.name_en}）</Link>
              </li>
            ))}
          </ul>
        </nav>
      </section>
    </>
  )
}
