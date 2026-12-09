import type { Metadata } from 'next'
import { readVisibleLocations } from '@/lib/data'
import { getArea } from '@/lib/area'
import { extractPlaceId } from '@/lib/maps'
import { PlanView, type PlanPlace } from './PlanView'

// 每個人的行程都不一樣，不給搜尋引擎收錄
export const metadata: Metadata = {
  title: '排我的曼谷行程 | 曼谷人',
  description: '把收藏的店排成每天的行程，一個連結分享給旅伴，一鍵用 Google Maps 開路線。',
  robots: { index: false, follow: true },
  alternates: { canonical: '/plan' },
}

export const revalidate = 3600

export default function PlanPage() {
  // 只帶排行程用得到的欄位，頁面資料才不會太大
  const places: PlanPlace[] = readVisibleLocations().map((l) => ({
    id: l.id,
    slug: l.slug ?? l.id,
    name_zh: l.name_zh,
    name_en: l.name_en,
    photo: l.photos?.[0] ?? '',
    category: l.category,
    area: getArea(l) || '',
    lat: l.lat,
    lng: l.lng,
    placeId: extractPlaceId(l.source_url),
  }))
  return <PlanView places={places} />
}
