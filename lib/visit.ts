import type { Location, VisitStatus } from './types'

// 到訪三級。有站主影片的一律算「拍過」；後台標成 filmed 但還沒貼影片連結的，先當「去過」
export function visitStatus(l: Pick<Location, 'social_embed_url' | 'has_video' | 'visit_status'>): VisitStatus {
  if (l.social_embed_url || l.has_video) return 'filmed'
  if (l.visit_status === 'filmed' || l.visit_status === 'visited') return 'visited'
  return 'collected'
}

const VISIT_RANK: Record<VisitStatus, number> = { filmed: 0, visited: 1, collected: 2 }
// 排序用：拍過 ＞ 去過 ＞ 收藏待訪
export function byVisitRank(a: Location, b: Location): number {
  return VISIT_RANK[visitStatus(a)] - VISIT_RANK[visitStatus(b)]
}

export const VISIT_META: Record<VisitStatus, { zh: string; en: string }> = {
  filmed: { zh: '曼谷人拍過', en: 'We filmed it' },
  visited: { zh: '曼谷人去過', en: 'We’ve been' },
  collected: { zh: '收藏待訪', en: 'On our list' },
}

// 介紹第一句：截在句號（。！？）處，不切在句子中間。開頭的「必點：…。」是亮點清單，略過
export function firstSentence(text: string | undefined, lang: 'zh' | 'en'): string {
  const s = (text ?? '').replace(/^必點：[^。]*。\s*/, '').trim()
  if (!s) return ''
  const re = lang === 'zh' ? /^[^。！？!?]*[。！？!?]/ : /^.*?[.!?](?=\s|$)/
  const m = s.match(re)
  const first = (m ? m[0] : s).trim()
  // 第一句太短（像「泰國首創！」）看不出內容，接上第二句
  if (m && first.length < (lang === 'zh' ? 10 : 25)) {
    const m2 = s.slice(m[0].length).trim().match(re)
    if (m2) return `${first}${lang === 'zh' ? '' : ' '}${m2[0].trim()}`
  }
  return first
}

// 曼谷日期 YYYY-MM-DD
export function bangkokDate(d: Date = new Date()): string {
  return new Date(d.getTime() + 7 * 3600000).toISOString().slice(0, 10)
}

// 截止日當天還算有效，隔天才下架
export function isExpired(l: Pick<Location, 'expiry_date'>, today = bangkokDate()): boolean {
  return !!l.expiry_date && l.expiry_date < today
}

// 「到 12/31」這種顯示用
export function shortDate(iso: string): string {
  const d = iso.length === 10 ? iso : bangkokDate(new Date(iso))
  return `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`
}

// 進本週區的條件：勾了本週、有寫入選理由、沒過期
export function isWeekly(l: Location, today = bangkokDate()): boolean {
  return !!l.weekly_pick && !!l.weekly_reason?.trim() && !isExpired(l, today)
}
