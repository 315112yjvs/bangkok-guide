import type { Location } from './types'
import { readCardLocations } from './data'
import { listAreas } from './collections'
import { resolveTag } from './tags'
import { visitStatus, isWeekly, bangkokDate, shortDate } from './visit'
import { TEMPLE_ROUTES } from './templeRoutes'
import { nearestStation } from './transit'

// 首頁「編輯台」的各區名單，伺服器算好再交給 PublicHomepage。
// 同一地點在首頁只出現一次，歸屬優先序：本週 ＞ 拍過 ＞ 私藏 ＞ 經典。
export const HOME_LIMIT = 6
// 區域入口只列有這麼多地點以上的街區
export const AREA_MIN = 5

const time = (s?: string) => (s ? new Date(s).getTime() : 0)

export type HomeRoute = {
  slug: string; title_zh: string; title_en: string; stops: number
  time_zh: string; time_en: string; station: string | null; covers: string[]
}

export type HomeData = {
  weekly: string[]; filmed: string[]; gems: string[]; classics: string[]
  routes: HomeRoute[]
  areas: { area: string; slug: string; count: number }[]
  stats: { updated: string | null; total: number; filmed: number }
  heroPhoto: string | null
  heroFocus?: Record<string, number>
}

// 路線所需時間：從「…大約 1 到 1.5 小時」這類說明取最後一個時數（取上限），卡片只顯示「1.5 小時」
function shortDuration(text: string, lang: 'zh' | 'en'): string {
  if (lang === 'zh') {
    const m = text.match(/(\d+(?:\.\d+)?)\s*(小時|分鐘)(?!.*(小時|分鐘))/)
    return m ? `${m[1]} ${m[2]}` : text
  }
  const m = text.match(/(\d+(?:\.\d+)?)\s*(hours?|minutes?)(?!.*(hours?|minutes?))/i)
  return m ? `${m[1]} ${m[2]}` : text
}

export function buildHome(all: Location[] = readCardLocations()): HomeData {
  const today = bangkokDate()
  const used = new Set<string>()
  const take = (items: Location[], limit = HOME_LIMIT) => {
    const out = items.filter((l) => !used.has(l.id)).slice(0, limit)
    out.forEach((l) => used.add(l.id))
    return out.map((l) => l.id)
  }
  // 拍過 ＞ 去過 ＞ 收藏待訪，同級再依影片／上架時間新到舊
  const rank = { filmed: 0, visited: 1, collected: 2 } as const
  const byTrust = (a: Location, b: Location) =>
    rank[visitStatus(a)] - rank[visitStatus(b)] ||
    time(b.featured_at ?? b.approved_at) - time(a.featured_at ?? a.approved_at)

  const weeklyList = all.filter((l) => isWeekly(l, today)).sort((a, b) => time(b.weekly_at) - time(a.weekly_at))
  const filmedAll = all.filter((l) => visitStatus(l) === 'filmed').sort((a, b) => time(b.featured_at) - time(a.featured_at))

  const weekly = take(weeklyList)
  const filmed = take(filmedAll)
  // 私藏、經典：整份名單（拍過、去過排前面，收藏待訪在後面且卡片有標示），首頁先顯示 12 個，其餘按「查看全部」展開
  const gems = take(all.filter((l) => resolveTag(l) === 'hidden_gem').sort(byTrust), Infinity)
  const classics = take(all.filter((l) => resolveTag(l) === 'evergreen').sort(byTrust), Infinity)

  const byId = new Map(all.map((l) => [l.id, l]))
  const routes: HomeRoute[] = TEMPLE_ROUTES.slice(0, 3).map((r) => {
    const stops = r.stops.map((s) => byId.get(s.id)).filter((l): l is Location => !!l)
    const first = stops[0]
    const st = first ? nearestStation(first.lat, first.lng) : null
    return {
      slug: r.slug, title_zh: r.title_zh, title_en: r.title_en, stops: r.stops.length,
      time_zh: shortDuration(r.duration_zh, 'zh'), time_en: shortDuration(r.duration_en, 'en'),
      station: st ? `${st.sys} ${st.name}` : null,
      covers: stops.slice(0, 3).map((l) => l.photos[0]).filter(Boolean),
    }
  })

  // 「本週更新於」：最近一次勾本週、拍影片或上架新店的日期
  const latest = Math.max(0, ...all.map((l) => Math.max(time(l.weekly_at), time(l.featured_at), time(l.approved_at))))

  const hero = byId.get(weekly[0]) ?? filmedAll[0]

  return {
    weekly, filmed, gems, classics, routes,
    areas: listAreas(all).filter((a) => a.count >= AREA_MIN),
    stats: { updated: latest ? shortDate(new Date(latest).toISOString()) : null, total: all.length, filmed: filmedAll.length },
    heroPhoto: hero?.photos[0] ?? null,
    heroFocus: hero?.photo_focus,
  }
}
