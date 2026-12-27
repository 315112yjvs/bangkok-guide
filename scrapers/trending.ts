import { FIRECRAWL_NO_CREDIT, firecrawlScrape, firecrawlSearch, sleep, type SearchResult } from './shared'
import { extractTrendingVenues, type TrendingMention } from './extract'
import { isChain } from './chains'
import { similarity } from '@/lib/dedup'
import type { Category, Evidence } from '@/lib/types'

// 「找熱點」模式：不再問 Google「哪家評價好」，而是看「最近一個月誰被提到」。
// 1) 泰國媒體/部落格的新店整理文（搜尋限定近一個月，抓全文）
// 2) TikTok / IG / Pantip 近一個月的貼文標題與摘要
// 3) AI 抽出店名＋被提到的理由，跨來源合併、算被提到幾次
// 之後由 index.ts 拿去 Google 驗證（真的存在、在曼谷、有營業、評分夠）才進待審。

// 整理文：會把搜尋結果的文章全文抓回來（每篇算一次 Firecrawl 抓取）
const ARTICLE_QUERIES = [
  'ร้านเปิดใหม่ กรุงเทพ เดือนนี้',
  'คาเฟ่เปิดใหม่ กรุงเทพ',
  'ร้านอาหารเปิดใหม่ กรุงเทพ ห้ามพลาด',
  'บาร์เปิดใหม่ กรุงเทพ',
  'ร้านดัง กรุงเทพ กำลังฮิต ไวรัล',
  'new restaurants Bangkok this month',
  'new cafes Bangkok openings',
  'new bars Bangkok opening',
]
const ARTICLES_PER_QUERY = 4

// 社群：只用搜尋結果的標題＋摘要（不抓內頁，便宜）
const SOCIAL_QUERIES = [
  'site:tiktok.com ร้านเปิดใหม่ กรุงเทพ',
  'site:tiktok.com คาเฟ่เปิดใหม่ กรุงเทพ',
  'site:tiktok.com ร้านไวรัล กรุงเทพ ต้องไป',
  'site:tiktok.com Bangkok new cafe',
  'site:tiktok.com Bangkok new restaurant viral',
  'site:instagram.com คาเฟ่เปิดใหม่ กรุงเทพ',
  'site:instagram.com Bangkok new opening restaurant',
  'site:pantip.com ร้านเปิดใหม่ กรุงเทพ',
]
const SOCIAL_PER_QUERY = 10

// 只看近一個月的內容（Google 搜尋的時間篩選參數）
const RECENT = 'qdr:m'

export type Doc = { url: string; title: string; text: string }

export type TrendingCandidate = {
  name: string
  category: Category
  isNew: boolean
  mentions: number      // 幾個不同來源網址提到
  evidence: Evidence[]
}

function hostOf(url: string): string {
  try { return new URL(url).hostname.replace(/^www\./, '') } catch { return '' }
}

async function collectDocs(): Promise<{ articles: Doc[]; social: Doc[] }> {
  const seen = new Set<string>()
  const articles: Doc[] = []
  const social: Doc[] = []
  let failed = 0
  let lastError = ''
  const total = ARTICLE_QUERIES.length + SOCIAL_QUERIES.length

  for (const query of ARTICLE_QUERIES) {
    try {
      const results: SearchResult[] = await firecrawlSearch(query, ARTICLES_PER_QUERY, { tbs: RECENT, scrape: true })
      for (const r of results) {
        if (!r.url || seen.has(r.url)) continue
        // 社群站的內頁抓不到有用內容，交給下面的摘要流程
        if (/tiktok\.com|instagram\.com|facebook\.com|youtube\.com/.test(r.url)) continue
        let text = (r.markdown ?? '').trim()
        // 轉址結果沒有連同全文回來，另外補抓一次
        if (text.length < 400) {
          try { text = (await firecrawlScrape(r.url)).trim() } catch (err) {
            // 額度用完就不用再一篇篇試了，整組搜尋當失敗
            if (err instanceof Error && err.message === FIRECRAWL_NO_CREDIT) throw err
            continue
          }
        }
        if (text.length < 400) continue
        seen.add(r.url)
        articles.push({ url: r.url, title: r.title ?? '', text })
      }
    } catch (err) {
      failed++
      lastError = err instanceof Error ? err.message : String(err)
      console.error('[trending] article search failed:', query, err)
    }
    await sleep(600)
  }

  for (const query of SOCIAL_QUERIES) {
    try {
      const results: SearchResult[] = await firecrawlSearch(query, SOCIAL_PER_QUERY, { tbs: RECENT })
      for (const r of results) {
        if (!r.url || seen.has(r.url)) continue
        const text = [r.title, r.description].filter(Boolean).join(' — ').trim()
        if (text.length < 15) continue
        seen.add(r.url)
        social.push({ url: r.url, title: r.title ?? '', text: text.slice(0, 600) })
      }
    } catch (err) {
      failed++
      lastError = err instanceof Error ? err.message : String(err)
      console.error('[trending] social search failed:', query, err)
    }
    await sleep(600)
  }

  console.log(`[trending] collected ${articles.length} articles, ${social.length} social posts（${failed}/${total} 組搜尋失敗）`)
  // 全部搜尋都失敗多半是 Firecrawl 出狀況（額度用完、API 改版），要讓後台顯示錯誤，不要回「新增 0 筆」
  // 額度在跑到一半時用完，前面幾組成功但什麼都沒抓到，也一樣要報錯
  if (failed === total || (failed > 0 && articles.length + social.length === 0)) {
    throw new Error(`Firecrawl 搜尋失敗：${lastError || '請看終端機的錯誤訊息'}`)
  }
  return { articles, social }
}

// 把社群摘要切成每批約 6000 字，避免像舊版一樣只讀到前面幾則
function chunkDocs(docs: Doc[], maxChars = 6000): Doc[][] {
  const chunks: Doc[][] = []
  let cur: Doc[] = []
  let size = 0
  for (const d of docs) {
    if (cur.length > 0 && size + d.text.length > maxChars) { chunks.push(cur); cur = []; size = 0 }
    cur.push(d)
    size += d.text.length
  }
  if (cur.length > 0) chunks.push(cur)
  return chunks
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++
      out[i] = await fn(items[i])
    }
  }))
  return out
}

const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9\u00C0-\u024F\u0E00-\u0E7F\u4E00-\u9FFF]+/gi, '')

// 同一家店在不同來源的寫法略有出入（大小寫、空白、分店字樣），正規化後相似度夠高就視為同一家
function sameVenue(a: string, b: string): boolean {
  const na = normalize(a), nb = normalize(b)
  if (!na || !nb) return false
  if (na === nb) return true
  if (Math.min(na.length, nb.length) >= 6 && (na.includes(nb) || nb.includes(na))) return true
  return similarity(na, nb) >= 0.85
}

// 社群平台上每則貼文都是不同人發的，各算一次；其他網站同一個網域只算一次
// （同一家媒體的兩篇排行文章不算「兩個來源」，之前 Lifestyle Asia 一站就灌進 17 家酒吧）
const SOCIAL_HOSTS = /(^|\.)(tiktok\.com|instagram\.com|facebook\.com|threads\.net|threads\.com|x\.com|twitter\.com|youtube\.com|pantip\.com)$/
export function countSources(evidence: Evidence[]): number {
  const keys = new Set(evidence.map((e) => {
    const host = hostOf(e.url)
    return SOCIAL_HOSTS.test(host) ? e.url : host
  }))
  return keys.size
}

// 被越多來源提到排越前面；同分時不同網域多的優先（避免同一站洗版），再來是新開幕
const byHeat = (a: TrendingCandidate, b: TrendingCandidate) =>
  b.mentions - a.mentions ||
  new Set(b.evidence.map((e) => hostOf(e.url))).size - new Set(a.evidence.map((e) => hostOf(e.url))).size ||
  Number(b.isNew) - Number(a.isNew)

export function aggregateMentions(mentions: TrendingMention[]): TrendingCandidate[] {
  const groups: { names: string[]; cats: Category[]; isNew: boolean; evidence: Evidence[] }[] = []
  for (const m of mentions) {
    let g = groups.find((x) => x.names.some((n) => sameVenue(n, m.name)))
    if (!g) { g = { names: [], cats: [], isNew: false, evidence: [] }; groups.push(g) }
    g.names.push(m.name)
    g.cats.push(m.category)
    if (m.isNew) g.isNew = true
    // 同一個網址只算一次
    if (!g.evidence.some((e) => e.url === m.url)) {
      g.evidence.push({ url: m.url, title: m.title.slice(0, 120), quote: m.why, ...(m.facts ? { facts: m.facts } : {}) })
    }
  }

  const mode = <T,>(arr: T[]): T => {
    const count = new Map<T, number>()
    for (const x of arr) count.set(x, (count.get(x) ?? 0) + 1)
    return Array.from(count.entries()).sort((a, b) => b[1] - a[1])[0][0]
  }

  return groups
    .map((g) => ({
      name: mode(g.names),
      category: mode(g.cats),
      isNew: g.isNew,
      mentions: countSources(g.evidence),
      evidence: g.evidence,
    }))
    .sort(byHeat)
}

// 熱度驗證：每次跑下來幾乎沒有店會被 2 個以上的來源同時提到（2026-12-14 實測 75 家都是 0），
// 所以對排名前面的候選店，各用店名再搜一次近一個月的 TikTok / IG / Pantip，把搜到的不同貼文也算進來源。
const HEAT_VERIFY = 30
const HEAT_PER_QUERY = 10

// 只算單則貼文，不算帳號首頁、標籤頁、搜尋頁（店家自己的 IG 首頁不是別人在討論）。
// 同一則貼文常有好幾種網址（/reel8/reel/…、帶 ?__d= 參數），統一成一個，避免重複算
function canonicalPost(url: string): string | null {
  let m = url.match(/tiktok\.com\/@([^/?#]+)\/(?:video|photo)\/(\d+)/)
  if (m) return `https://www.tiktok.com/@${m[1]}/video/${m[2]}`
  m = url.match(/instagram\.com\/(?:[^/?#]+\/)*(?:p|reel|reels)\/([A-Za-z0-9_-]+)/)
  if (m) return `https://www.instagram.com/p/${m[1]}/`
  m = url.match(/pantip\.com\/topic\/(\d+)/)
  if (m) return `https://pantip.com/topic/${m[1]}`
  return null
}

// 貼文要看得出是在講吃喝玩樂的店，不然 "Sorn" 會搜到汽車稅、韓團成員，"Mother Bangkok" 會搜到太后國喪
const VENUE_CONTEXT = /(?<![a-z])(restaurants?|caf[eé]s?|coffee|bars?|cocktails?|bistro|bakery|brunch|dinner|lunch|menu|michelin|omakase|desserts?|food|foodie|eats?|eating)(?![a-z])|ร้าน|คาเฟ่|กาแฟ|อาหาร|เมนู|อร่อย|ขนม|บาร์|ค็อกเทล|มิชลิน|ของหวาน|ชาบู|หมูกระทะ|ปิ้งย่าง|บุฟเฟ่ต์|餐廳|咖啡|酒吧|美食|甜點/i

// 也要看得出在曼谷：同名的店世界各地都有（"Pink Cafe" 會搜到清奈、菲律賓的店）
const BANGKOK_CONTEXT = /bangkok|bkk|กรุงเทพ|กทม|曼谷|sukhumvit|สุขุมวิท|thonglor|thong lo|ทองหล่อ|ekkamai|เอกมัย|ari\b|อารีย์|siam|สยาม|silom|สีลม|sathorn|สาทร|chinatown|yaowarat|เยาวราช|ratchada|รัชดา|phrom phong|พร้อมพงษ์|asok|อโศก|chit lom|chidlom|ชิดลม|ploenchit|เพลินจิต|lumpini|ลุมพินี|charoenkrung|charoen krung|เจริญกรุง|bang rak|บางรัก|ladprao|lat phrao|ลาดพร้าว|ratchathewi|ราชเทวี|phaya thai|พญาไท|on nut|อ่อนนุช|bang na|บางนา|nonthaburi|นนทบุรี|samut prakan|สมุทรปราการ|iconsiam|emsphere|emquartier|central world|centralworld|one bangkok|siam paragon|samyan|สามย่าน|ari soi|chatuchak|จตุจักร|riverside|ริมแม่น้ำเจ้าพระยา/i

function nameRegex(name: string): RegExp | null {
  const parts = name.toLowerCase().split(/[^a-z0-9\u00C0-\u024F\u0E00-\u0E7F\u4E00-\u9FFF]+/).filter(Boolean)
  if (parts.length === 0) return null
  const esc = parts.map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  // 整個字比對：「Sorn」不會吃到「sssorn_chonnasorn」
  // 英文店名前後也不能黏著泰文字（「ภูKitchen」不是「Kitchen」）；泰文店名本來就不分詞，只看英數字
  const edge = /^[a-z0-9]/.test(parts[0]) ? 'a-z0-9\u0E00-\u0E7F' : 'a-z0-9'
  return new RegExp(`(?<![${edge}])${esc.join('[^a-z0-9\u0E00-\u0E7F]*')}(?![${edge}])`, 'i')
}

export async function verifyHeat(c: TrendingCandidate): Promise<Evidence[]> {
  // 太短的店名（例如 "Kin"）一搜會搜到一堆無關貼文，不驗
  const re = normalize(c.name).length >= 4 ? nameRegex(c.name) : null
  if (!re) return []
  const query = `"${c.name}" (site:tiktok.com OR site:instagram.com OR site:pantip.com)`
  const results = await firecrawlSearch(query, HEAT_PER_QUERY, { tbs: RECENT })
  const known = new Set(c.evidence.map((e) => canonicalPost(e.url) ?? e.url))
  const added: Evidence[] = []
  for (const r of results) {
    const url = r.url ? canonicalPost(r.url) : null
    if (!url || known.has(url)) continue
    // 帳號名稱（@xxx）不算提到店名，只看貼文內容
    const text = `${r.title ?? ''} ${r.description ?? ''}`.replace(/\(?@[\w.]+\)?/g, ' ')
    if (!re.test(text) || !VENUE_CONTEXT.test(text) || !BANGKOK_CONTEXT.test(text)) continue
    known.add(url)
    added.push({ url, title: (r.title ?? '').slice(0, 120), quote: `（社群貼文）${(r.description ?? '').slice(0, 160)}` })
  }
  return added
}

async function addHeat(candidates: TrendingCandidate[]): Promise<void> {
  const top = candidates.slice(0, HEAT_VERIFY)
  let failed = 0
  await mapLimit(top, 3, async (c) => {
    try {
      const extra = await verifyHeat(c)
      if (extra.length === 0) return
      c.evidence.push(...extra)
      c.mentions = countSources(c.evidence)
    } catch (err) {
      failed++
      console.error('[trending] heat search failed:', c.name, err)
    }
  })
  console.log(`[trending] 熱度驗證 ${top.length} 家（${failed} 家搜尋失敗）`)
}

export async function findTrendingCandidates(): Promise<TrendingCandidate[]> {
  const { articles, social } = await collectDocs()

  // 文章一篇一次（全文較長）；社群摘要分批
  const batches: Doc[][] = [...articles.map((a) => [a]), ...chunkDocs(social)]
  let aiFailed = 0
  let aiError = ''
  const results = await mapLimit(batches, 4, async (batch) => {
    try {
      return await extractTrendingVenues(batch)
    } catch (err) {
      aiFailed++
      aiError = err instanceof Error ? err.message : String(err)
      console.error('[trending] AI extraction failed:', err)
      return []
    }
  })
  // 全部抽取都失敗多半是 Anthropic 額度用完或金鑰失效，要讓後台顯示錯誤，不要回「新增 0 筆」
  if (batches.length > 0 && aiFailed === batches.length) {
    const reason = /credit balance/i.test(aiError) ? 'Anthropic API 額度不足' : aiError.slice(0, 200)
    throw new Error(`AI 抽取店名全部失敗：${reason}`)
  }
  const mentions = results.flat()
  console.log(`[trending] AI extracted ${mentions.length} mentions（${aiFailed}/${batches.length} 批失敗）`)

  const candidates = await rankCandidates(mentions)
  console.log(`[trending] ${candidates.length} distinct venues, ${candidates.filter((c) => c.mentions >= 2).length} mentioned 2+ times`)
  return candidates
}

// 合併同店 → 拿掉連鎖品牌 → 熱度驗證 → 依熱度排序
export async function rankCandidates(mentions: TrendingMention[]): Promise<TrendingCandidate[]> {
  const all = aggregateMentions(mentions)
  // 連鎖品牌開分店不算新店，用店名搜熱度也只會搜到整個品牌，直接略過
  const chains = all.filter((c) => isChain(c.name))
  if (chains.length > 0) console.log(`[trending] 略過連鎖品牌 ${chains.length} 家：${chains.map((c) => c.name).join('、')}`)
  const candidates = all.filter((c) => !isChain(c.name))
  // 先驗新開幕的店（最可能被收），再驗其他被提到的店
  candidates.sort((a, b) => Number(b.isNew) - Number(a.isNew) || byHeat(a, b))
  await addHeat(candidates)
  candidates.sort(byHeat)
  return candidates
}
