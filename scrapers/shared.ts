import type { Category, LocationTag } from '@/lib/types'

// 爬蟲階段不再用 AI 生成文案（文案改由使用者自己寫），只填分類標籤
const CATEGORY_LABEL: Record<Category, { zh: string; en: string }> = {
  food:      { zh: '餐廳',   en: 'Restaurant' },
  cafe:      { zh: '咖啡廳', en: 'Cafe' },
  shopping:  { zh: '購物',   en: 'Shopping' },
  nightlife: { zh: '酒吧',   en: 'Bar' },
  hotel:     { zh: '飯店',   en: 'Hotel' },
  attraction:{ zh: '景點',   en: 'Attraction' },
  temple:    { zh: '拜拜',   en: 'Temple' },
}

export function categoryLabel(category: Category | undefined): { zh: string; en: string } {
  return CATEGORY_LABEL[(category ?? 'food') as Category] ?? { zh: '地點', en: 'Place' }
}

export type ScrapedItem = {
  name_en: string
  name_zh: string
  description_en: string
  description_zh: string
  category?: Category
  address: string
  lat: number
  lng: number
  photos: string[]
  source_url: string
  rating: number
  price_range: 1 | 2 | 3 | 4
  tag?: LocationTag
  highlights?: string[]
  local_ratio?: number
}

// maxAge: 0 代表一定抓即時版本（例如 IG 個人頁要看到最新貼文），不用 Firecrawl 的快取
export async function firecrawlScrape(url: string, opts: { maxAge?: number } = {}): Promise<string> {
  const apiKey = process.env.FIRECRAWL_API_KEY
  if (!apiKey) throw new Error('FIRECRAWL_API_KEY not set')

  const res = await fetch('https://api.firecrawl.dev/v2/scrape', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ url, formats: ['markdown'], ...(opts.maxAge !== undefined ? { maxAge: opts.maxAge } : {}) }),
  })

  if (!res.ok) throw new Error(`Firecrawl error: ${res.status}`)
  const data = await res.json()
  return data.data?.markdown ?? ''
}

export type SearchResult = { url: string; title: string; description: string; markdown?: string }

// tbs：Google 的時間篩選（qdr:w 近一週、qdr:m 近一個月）；scrape：連同搜尋結果的頁面全文一起抓回來
export async function firecrawlSearch(
  query: string,
  limit = 5,
  opts: { tbs?: string; scrape?: boolean } = {}
): Promise<SearchResult[]> {
  const apiKey = process.env.FIRECRAWL_API_KEY
  if (!apiKey) throw new Error('FIRECRAWL_API_KEY not set')

  const request = () => fetch('https://api.firecrawl.dev/v2/search', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      query,
      limit,
      country: 'th',
      ...(opts.tbs ? { tbs: opts.tbs } : {}),
      ...(opts.scrape ? { scrapeOptions: { formats: ['markdown'], onlyMainContent: true } } : {}),
    }),
  })

  // 429 = Firecrawl 每分鐘次數上限：等一下再試，不要直接放棄這組關鍵字
  let res = await request()
  for (const wait of [8000, 20000, 40000]) {
    if (res.status !== 429) break
    await sleep(wait)
    res = await request()
  }

  if (!res.ok) throw new Error(`Firecrawl search error: ${res.status}`)
  const data = await res.json()
  // v2 的結果放在 data.web（v1 是直接一個陣列；2026-12 v1 已下架回 410）
  return (data.data?.web ?? []) as SearchResult[]
}

export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

// Basic name cleaning: strip Thai characters and trim
export function cleanName(raw: string): string {
  return raw.replace(/[฀-๿]/g, '').replace(/\s+/g, ' ').trim()
}
