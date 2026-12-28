import table from '@/data/highlights-zh.json'

// 店家亮點原始資料是英文（爬蟲給的）。中文名稱與種類查 data/highlights-zh.json：
//  dish＝點得到的餐點（顯示在「必點」）、feature＝環境或特點（顯示在「特色」）、skip＝沒意義不顯示。
// 查不到的照原文放「必點」。只在伺服器端用，整張表不會送到瀏覽器。
export type HighlightItem = { en: string; zh: string }
export type HighlightGroups = { dishes: HighlightItem[]; features: HighlightItem[] }

const TABLE = table as unknown as Record<string, [string, 'dish' | 'feature' | 'skip']>

export function groupHighlights(list: string[] | undefined): HighlightGroups {
  const out: HighlightGroups = { dishes: [], features: [] }
  for (const en of list ?? []) {
    const [zh, kind] = TABLE[en] ?? [en, 'dish']
    if (kind === 'skip') continue
    out[kind === 'feature' ? 'features' : 'dishes'].push({ en, zh })
  }
  return out
}
