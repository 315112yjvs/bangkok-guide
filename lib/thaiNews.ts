import Anthropic from '@anthropic-ai/sdk'

// 泰國新聞推播：每逢曼谷時間偶數點，抓過去兩小時的泰國新聞 RSS，
// 由 Claude 挑出大事與生活話題寫成曼谷人 Threads 貼文，傳到站主的 Telegram。
// 不存狀態：每次只看「上一個偶數點到這個偶數點」之間發佈的新聞，前後兩次不會重疊。

const FEEDS: { name: string; url: string }[] = [
  { name: 'Thairath', url: 'https://www.thairath.co.th/rss/news' },
  { name: 'Khaosod', url: 'https://www.khaosod.co.th/feed' },
  { name: 'Matichon', url: 'https://www.matichon.co.th/feed' },
  { name: 'Bangkok Post', url: 'https://www.bangkokpost.com/rss/data/most-recent.xml' },
  { name: 'Khaosod English', url: 'https://www.khaosodenglish.com/feed/' },
  { name: 'The Thaiger', url: 'https://thethaiger.com/feed' },
  { name: 'Marketing Oops', url: 'https://www.marketingoops.com/feed/' },
  { name: 'Marketeer', url: 'https://marketeeronline.co/feed' },
  { name: 'Brand Inside', url: 'https://brandinside.asia/feed/' },
]

const HOUR = 3600_000
const BKK_OFFSET = 7 * HOUR

type NewsItem = { source: string; title: string; link: string; summary: string; published: number }
type Post = { text: string; sources: string[] }

function decode(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&apos;|&#039;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/[​-‏⁠﻿]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function tag(xml: string, name: string): string {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`))
  return m ? decode(m[1]) : ''
}

function parseDate(s: string): number {
  if (!s) return NaN
  // 沒寫時區的（Bangkok Post 頻道層級）當成曼谷時間
  const withTz = /[+-]\d{4}$|GMT$|UTC$|Z$/.test(s.trim()) ? s : `${s} +0700`
  return Date.parse(withTz)
}

async function fetchFeed(feed: { name: string; url: string }): Promise<NewsItem[]> {
  try {
    const res = await fetch(feed.url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (news-digest)' },
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    })
    if (!res.ok) return []
    const xml = await res.text()
    return (xml.match(/<item[\s>][\s\S]*?<\/item>/g) ?? []).map((it) => ({
      source: feed.name,
      title: tag(it, 'title'),
      link: tag(it, 'link'),
      summary: tag(it, 'description').slice(0, 300),
      published: parseDate(tag(it, 'pubDate')),
    }))
  } catch (err) {
    console.error('[thai-news] feed failed', feed.name, err)
    return []
  }
}

/** 這次要看的時間範圍：上一個曼谷偶數點 ～ 這個曼谷偶數點。hours 有給就改看「現在往前 N 小時」（測試用）。 */
export function newsWindow(now = Date.now(), hours?: number): { from: number; to: number } {
  if (hours) return { from: now - hours * HOUR, to: now }
  const bkkHour = Math.floor((now + BKK_OFFSET) / HOUR)
  const to = (bkkHour - (bkkHour % 2)) * HOUR - BKK_OFFSET
  return { from: to - 2 * HOUR, to }
}

function bkkTime(ms: number): string {
  const d = new Date(ms + BKK_OFFSET)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`
}

let _client: Anthropic | null = null
const client = () => (_client ??= new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY }))

const POST_SCHEMA = {
  type: 'object',
  properties: {
    posts: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          sources: { type: 'array', items: { type: 'string' } },
        },
        required: ['text', 'sources'],
        additionalProperties: false,
      },
    },
  },
  required: ['posts'],
  additionalProperties: false,
}

async function writePosts(items: NewsItem[]): Promise<Post[]> {
  const list = items
    .map((n, i) => `[${i}] ${n.source}｜${bkkTime(n.published)}\n標題：${n.title}\n摘要：${n.summary}\n連結：${n.link}`)
    .join('\n\n')

  const res = await client().messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 16000,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: POST_SCHEMA } },
    system: `你是 Threads 帳號「曼谷人」的小編。曼谷人是住在曼谷的台灣人經營的帳號，讀者是在泰國生活、常來泰國玩、或對泰國有興趣的台灣人。你的工作是從泰國新聞裡挑出讀者會有興趣的新聞，寫成可以直接發在 Threads 的貼文。

挑選：
- 大事要挑：政治與政策、經濟與匯率物價、簽證與入境規定、交通、天氣災害、重大社會事件與治安、公共衛生、跟觀光客或外國人有關的新規定。
- 生活小事也要挑，這類讀者最愛看：品牌聯名與限定商品（例如手標茶出寶可夢聯名飲料）、超商與連鎖店新品、新開幕的店和商場、美食與飲料話題、展覽市集與活動、演唱會與追星、泰劇泰星、網路爆紅話題、旅遊景點新消息、有趣或暖心的社會新聞。
- 不挑：一般小車禍、地方小案件、純股市盤勢、企業人事異動、沒有話題性的公關稿。
- 不同媒體報導同一件事，合併成一則，sources 放所有相關連結。
- 最多 10 則，大事排前面，生活小事排後面。真的沒有讀者會有興趣的就回傳空陣列。

寫法：
- 繁體中文、台灣用語，泰國人名地名第一次出現時附英文或泰文原名。
- 每則 120 到 350 字，Threads 上限 500 字。
- 第一行就講清楚發生什麼事，讓人一眼看懂。接著用 2 到 3 個短段落補充細節。
- 有影響到在泰台灣人或觀光客的，最後補一句實際影響或提醒。生活小事可以寫得輕鬆一點，有販售日期、地點、價格就寫出來。
- 最後一行放一個主題標籤，例如 #泰國新聞。
- 語氣自然、像人在講話，可以用 0 到 2 個 emoji。
- 只寫新聞裡有的事實，不要編造數字、引述或細節；摘要資訊不足就寫短一點。
- 禁止使用破折號（— 或 ——），禁止「不是…而是…」句型，不要用「值得注意的是」「總而言之」這類套話。`,
    messages: [{ role: 'user', content: `以下是過去兩小時的泰國新聞，請挑出讀者會有興趣的新聞並寫成貼文：\n\n${list}` }],
  })

  if (res.stop_reason === 'refusal') throw new Error('Claude 拒絕處理這批新聞')
  if (res.stop_reason === 'max_tokens') throw new Error('Claude 輸出被截斷')
  const text = res.content.find((b) => b.type === 'text')
  if (!text || text.type !== 'text') throw new Error('Claude 沒有回傳內容')
  const data = JSON.parse(text.text) as { posts: Post[] }
  return data.posts.map((p) => ({ text: p.text.replace(/\s*—{1,2}\s*/g, '，'), sources: p.sources }))
}

async function sendTelegram(text: string): Promise<void> {
  const token = process.env.TELEGRAM_BOT_TOKEN
  const chatId = process.env.TELEGRAM_CHAT_ID
  if (!token || !chatId) throw new Error('缺少 TELEGRAM_BOT_TOKEN 或 TELEGRAM_CHAT_ID')
  const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: chatId, text, link_preview_options: { is_disabled: true } }),
  })
  if (!res.ok) throw new Error(`Telegram 傳送失敗 ${res.status}：${await res.text()}`)
}

export async function runThaiNews(opts: { hours?: number; dryRun?: boolean } = {}) {
  const { from, to } = newsWindow(Date.now(), opts.hours)
  const all = (await Promise.all(FEEDS.map(fetchFeed))).flat()
  const seen = new Set<string>()
  const items = all
    .filter((n) => n.title && n.link && n.published >= from && n.published < to)
    .filter((n) => !seen.has(n.link) && seen.add(n.link))
    .sort((a, b) => b.published - a.published)
    .slice(0, 120)

  const range = `${bkkTime(from)}～${bkkTime(to).slice(-5)}`
  const posts = items.length ? await writePosts(items) : []

  const messages = posts.length
    ? [
        `🇹🇭 泰國新聞 ${range}，共 ${posts.length} 則（每則一個訊息，長按即可複製）`,
        ...posts.map((p) => `${p.text}\n\n來源：\n${p.sources.join('\n')}`),
      ]
    : [`🇹🇭 泰國新聞 ${range}：這段時間沒有值得發的新聞（共掃過 ${items.length} 則）`]

  if (!opts.dryRun) for (const m of messages) await sendTelegram(m)
  return { range, scanned: items.length, posts: posts.length, messages }
}
