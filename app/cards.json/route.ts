import { NextResponse } from 'next/server'
import { readCardLocations } from '@/lib/data'

// 首頁的完整地點清單（搜尋、分類、地圖、展開全部用）。首頁 HTML 只帶分區畫面上的店，
// 使用者需要時才抓這份；跟首頁一樣每小時重建，走 CDN 快取
export const revalidate = 3600

export function GET() {
  return NextResponse.json(readCardLocations())
}
