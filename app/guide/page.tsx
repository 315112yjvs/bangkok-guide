import type { Metadata } from 'next'
import { readCardLocations } from '@/lib/data'
import { GuideIndex } from './GuideIndex'

export const revalidate = 3600

export const metadata: Metadata = {
  title: '曼谷一日路線 | 曼谷人',
  description: '照順序走就好的曼谷一日路線：拜拜、散步、半日遊，每站附怎麼走、要準備什麼。',
  alternates: { canonical: '/guide' },
}

// 頂欄「一日路線」的列表頁。新增路線（data/temple-routes.json）會自動出現在這裡和首頁路線區
export default function GuideIndexPage() {
  return <GuideIndex locations={readCardLocations()} />
}
