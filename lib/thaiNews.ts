import { createHash } from 'crypto'
import Anthropic from '@anthropic-ai/sdk'

// 泰國新聞推播：每逢曼谷時間偶數點，抓過去兩小時的泰國新聞 RSS，
// 由 Claude 挑出大事與生活話題寫成曼谷人 Threads 貼文，傳到站主的 Telegram。
// 每次只看「上一個偶數點到這個偶數點」之間發佈的新聞；推過的新聞記在 GitHub 的 news-state 分支，
// 不同媒體晚一點報導同一件事時不會再推（有新進展才寫成後續）。
// 每則附新聞圖片與「發到 Threads」按鈕；曼谷 0～6 點的推送不響鈴。

// pages：WordPress 新聞來源一頁只有最近 1.5～2 小時的新聞，白天會漏，多抓第 2 頁（?paged=2）
type Feed = { name: string; url: string; pages?: number }
const FEEDS: Feed[] = [
  { name: 'Thairath', url: 'https://www.thairath.co.th/rss/news' },
  { name: 'Khaosod', url: 'https://www.khaosod.co.th/feed' },
  { name: 'Matichon', url: 'https://www.matichon.co.th/feed', pages: 2 },
  { name: 'Bangkok Post', url: 'https://www.bangkokpost.com/rss/data/most-recent.xml' },
  { name: 'Khaosod English', url: 'https://www.khaosodenglish.com/feed/', pages: 2 },
  { name: 'The Thaiger', url: 'https://thethaiger.com/feed', pages: 2 },
  { name: 'Marketing Oops', url: 'https://www.marketingoops.com/feed/' },
  { name: 'Marketeer', url: 'https://marketeeronline.co/feed', pages: 2 },
  { name: 'Brand Inside', url: 'https://brandinside.asia/feed/' },
  // 旅遊、生活、娛樂分類（跟上面綜合來源重複的連結會自動去掉）
  { name: 'TAT News', url: 'https://www.tatnews.org/feed/' },
  { name: 'The Thaiger', url: 'https://thethaiger.com/hot-news/tourism/feed' },
  { name: 'Bangkok Post', url: 'https://www.bangkokpost.com/rss/data/life.xml' },
  { name: 'Thairath', url: 'https://www.thairath.co.th/rss/lifestyle' },
  { name: 'Thairath', url: 'https://www.thairath.co.th/rss/entertain' },
  { name: 'Khaosod', url: 'https://www.khaosod.co.th/lifestyle/feed' },
  { name: 'Khaosod', url: 'https://www.khaosod.co.th/entertainment/feed' },
  { name: 'Matichon', url: 'https://www.matichon.co.th/lifestyle/feed' },
]

const HOUR = 3600_000
const BKK_OFFSET = 7 * HOUR

type NewsItem = { source: string; title: string; link: string; summary: string; published: number; image?: string }
type Post = { title: string; text: string; items: NewsItem[] }
type SentEntry = { at: number; title: string; links: string[] }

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

function findImage(raw: string): string | undefined {
  const m =
    raw.match(/<(?:media:content|media:thumbnail|enclosure)[^>]*url="([^"]+)"/) ??
    raw.match(/<img[^>]+src="([^"]+)"/) ??
    raw.match(/&lt;img[^&]+src=&quot;([^&]+)/)
  const url = m?.[1]?.replace(/&amp;/g, '&')
  return url && /^https?:\/\//.test(url) ? url : undefined
}

/** RSS 沒附圖的（Bangkok Post）去文章頁抓 og:image */
async function ogImage(link: string): Promise<string | undefined> {
  try {
    const res = await fetch(link, { headers: { 'User-Agent': 'Mozilla/5.0' }, signal: AbortSignal.timeout(8_000), cache: 'no-store' })
    if (!res.ok) return undefined
    const html = (await res.text()).slice(0, 200_000)
    const m =
      html.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i) ??
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i)
    return m?.[1]?.replace(/&amp;/g, '&')
  } catch {
    return undefined
  }
}

function parseDate(s: string): number {
  if (!s) return NaN
  // 沒寫時區的（Bangkok Post 頻道層級）當成曼谷時間
  const withTz = /[+-]\d{4}$|GMT$|UTC$|Z$/.test(s.trim()) ? s : `${s} +0700`
  return Date.parse(withTz)
}

async function fetchFeed(feed: Feed): Promise<NewsItem[]> {
  const urls = Array.from({ length: feed.pages ?? 1 }, (_, i) => (i ? `${feed.url}?paged=${i + 1}` : feed.url))
  return (await Promise.all(urls.map((url) => fetchFeedPage(feed.name, url)))).flat()
}

async function fetchFeedPage(name: string, url: string): Promise<NewsItem[]> {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (news-digest)' },
      signal: AbortSignal.timeout(15_000),
      cache: 'no-store',
    })
    if (!res.ok) return []
    const xml = await res.text()
    return (xml.match(/<item[\s>][\s\S]*?<\/item>/g) ?? []).map((it) => ({
      source: name,
      title: tag(it, 'title'),
      link: tag(it, 'link'),
      summary: tag(it, 'description').slice(0, 300),
      published: parseDate(tag(it, 'pubDate')),
      image: findImage(it),
    }))
  } catch (err) {
    console.error('[thai-news] feed failed', url, err)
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
          title: { type: 'string' },
          text: { type: 'string' },
          ids: { type: 'array', items: { type: 'integer' } },
        },
        required: ['title', 'text', 'ids'],
        additionalProperties: false,
      },
    },
  },
  required: ['posts'],
  additionalProperties: false,
}

async function writePosts(items: NewsItem[], sent: SentEntry[]): Promise<Post[]> {
  const list = items
    .map((n, i) => `[${i}] ${n.source}｜${bkkTime(n.published)}\n標題：${n.title}\n摘要：${n.summary}`)
    .join('\n\n')
  const history = sent.length
    ? sent.map((e) => `- ${bkkTime(e.at)}｜${e.title}`).join('\n')
    : '（沒有）'

  const res = await client().messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 16000,
    output_config: { effort: 'medium', format: { type: 'json_schema', schema: POST_SCHEMA } },
    system: `你是 Threads 帳號「曼谷人」的小編。曼谷人是住在曼谷的台灣人經營的旅遊與生活帳號，讀者是來泰國玩的觀光客、長住泰國的外國人，以及對泰國有興趣的台灣人。你的工作是從泰國新聞裡挑出觀光客和住在泰國的外國人用得到、會感興趣的新聞，寫成可以直接發在 Threads 的貼文。

挑選（依優先順序）：
1. 旅遊：景點開放或關閉、新景點、節慶活動、機場與航班、簽證與入境規定、觀光政策與優惠、交通（BTS、MRT、機場線、高鐵、巴士、計程車、Grab）、天氣與空污、海島與國家公園公告。
2. 吃喝玩樂：新開的餐廳咖啡廳酒吧、商場與市集、超商與連鎖店新品、品牌聯名與限定商品（例如手標茶出寶可夢聯名飲料）、美食飲料話題、展覽、演唱會、泰劇泰星活動、網路爆紅的店或話題。
3. 生活實用：物價、匯率、電費、酒類販售規定、禁酒日、國定假日、醫療與健保、租屋、銀行開戶、外國人相關法規、詐騙手法提醒、治安與安全提醒（觀光區、交通安全）。
4. 大事：只挑會影響觀光客或外國人生活的，例如全國性抗議、災害、疫情、重大政策。

不挑：
- 跟觀光客和外國人沒關係的國內政治角力、國會辯論、政黨新聞。
- 地方小案件、一般車禍、家暴情殺這類社會新聞（除非發生在觀光區，或是外國人需要知道的安全提醒）。
- 股市盤勢、企業財報、人事異動、沒有話題性的公關稿、泰國以外的國際新聞。

- 不同媒體報導同一件事，合併成一則，ids 放所有相關新聞的編號。
- 使用者訊息會附上最近兩天已經推過的新聞。同一件事沒有新進展就不要再寫；有新進展（新數字、官方回應、結果出爐）才寫，第一行開頭標「【後續】」，內容聚焦在新的部分。
- 最多 15 則，依上面的優先順序排。真的沒有符合的就回傳空陣列。

寫法：
- 繁體中文、台灣用語，泰國人名地名第一次出現時附英文或泰文原名。
- 每則 120 到 350 字，Threads 上限 500 字。
- 第一行就講清楚發生什麼事，讓人一眼看懂。接著用 2 到 3 個短段落補充細節。
- 有影響到在泰台灣人或觀光客的，最後補一句實際影響或提醒。生活小事可以寫得輕鬆一點，有販售日期、地點、價格就寫出來。
- 最後一行放一個主題標籤，例如 #泰國新聞。
- title 是給系統記錄用的一句話標題（20 字內），不會發出去。
- 語氣自然、像人在講話，可以用 0 到 2 個 emoji。
- 只寫新聞裡有的事實，不要編造數字、引述或細節；摘要資訊不足就寫短一點。
- 禁止使用破折號（— 或 ——），禁止「不是…而是…」句型，不要用「值得注意的是」「總而言之」這類套話。`,
    messages: [{
      role: 'user',
      content: `【最近兩天已經推過的新聞】\n${history}\n\n【過去兩小時的泰國新聞】\n${list}\n\n請挑出觀光客和住在泰國的外國人用得到、會感興趣的新聞並寫成貼文。`,
    }],
  })

  if (res.stop_reason === 'refusal') throw new Error('Claude 拒絕處理這批新聞')
  if (res.stop_reason === 'max_tokens') throw new Error('Claude 輸出被截斷')
  const text = res.content.find((b) => b.type === 'text')
  if (!text || text.type !== 'text') throw new Error('Claude 沒有回傳內容')
  const data = JSON.parse(text.text) as { posts: { title: string; text: string; ids: number[] }[] }
  return data.posts
    .map((p) => ({
      title: p.title,
      text: p.text.replace(/\s*—{1,2}\s*/g, '，'),
      items: Array.from(new Set(p.ids)).map((i) => items[i]).filter(Boolean),
    }))
    .filter((p) => p.items.length)
}

// ---------- 推過的紀錄（GitHub news-state 分支，不影響 main 也不觸發部署） ----------
const STATE_REPO = process.env.GITHUB_REPO ?? '315112yjvs/bangkok-guide'
const STATE_BRANCH = 'news-state'
const STATE_FILE = 'news-state.json'
const KEEP_MS = 48 * HOUR

async function gh(path: string, init: RequestInit = {}) {
  return fetch(`https://api.github.com/repos/${STATE_REPO}${path}`, {
    ...init,
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  })
}

async function readState(): Promise<{ sent: SentEntry[]; sha?: string }> {
  if (!process.env.GITHUB_TOKEN) return { sent: [] }
  const res = await gh(`/contents/${STATE_FILE}?ref=${STATE_BRANCH}`)
  if (res.status === 404) return { sent: [] }
  if (!res.ok) throw new Error(`讀取推送紀錄失敗 GitHub ${res.status}`)
  const j = (await res.json()) as { content: string; sha: string }
  const data = JSON.parse(Buffer.from(j.content, 'base64').toString('utf8')) as { sent?: SentEntry[] }
  return { sent: data.sent ?? [], sha: j.sha }
}

async function writeState(sent: SentEntry[], sha?: string): Promise<void> {
  if (!process.env.GITHUB_TOKEN) return
  const branch = await gh(`/git/ref/heads/${STATE_BRANCH}`)
  if (branch.status === 404) {
    // 分支的第一個 commit 也用 admin: 開頭，建立分支時 Vercel 才不會跑一次預覽部署
    const main = (await (await gh('/git/ref/heads/main')).json()) as { object: { sha: string } }
    const head = (await (await gh(`/git/commits/${main.object.sha}`)).json()) as { tree: { sha: string } }
    const init = (await (await gh('/git/commits', {
      method: 'POST',
      body: JSON.stringify({ message: 'admin: 建立泰國新聞推送紀錄分支', tree: head.tree.sha, parents: [main.object.sha] }),
    })).json()) as { sha: string }
    const made = await gh('/git/refs', { method: 'POST', body: JSON.stringify({ ref: `refs/heads/${STATE_BRANCH}`, sha: init.sha }) })
    if (!made.ok) throw new Error(`建立 ${STATE_BRANCH} 分支失敗 GitHub ${made.status}`)
  }
  const res = await gh(`/contents/${STATE_FILE}`, {
    method: 'PUT',
    body: JSON.stringify({
      // admin: 開頭的 commit 會被 vercel.json 的 ignoreCommand 略過，不會部署
      message: 'admin: 泰國新聞推送紀錄',
      branch: STATE_BRANCH,
      content: Buffer.from(JSON.stringify({ sent }, null, 1)).toString('base64'),
      ...(sha ? { sha } : {}),
    }),
  })
  if (!res.ok) throw new Error(`寫入推送紀錄失敗 GitHub ${res.status}：${(await res.text()).slice(0, 200)}`)
}

type TgOpts = { silent: boolean; button?: { text: string; url: string } }

async function tg(method: string, body: Record<string, unknown>): Promise<Response> {
  const token = process.env.TELEGRAM_BOT_TOKEN
  if (!token) throw new Error('缺少 TELEGRAM_BOT_TOKEN')
  return fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

async function sendText(text: string, o: TgOpts): Promise<void> {
  const chat_id = process.env.TELEGRAM_CHAT_ID
  if (!chat_id) throw new Error('缺少 TELEGRAM_CHAT_ID')
  const base = { chat_id, text, link_preview_options: { is_disabled: true }, disable_notification: o.silent }
  let res = await tg('sendMessage', o.button ? { ...base, reply_markup: { inline_keyboard: [[o.button]] } } : base)
  if (!res.ok && o.button) res = await tg('sendMessage', base) // 按鈕網址太長被拒時，至少文字要送到
  if (!res.ok) throw new Error(`Telegram 傳送失敗 ${res.status}：${await res.text()}`)
}

/** 有圖就傳圖片＋說明文字；圖片傳不了（網址失效、格式不支援）就退回純文字 */
async function sendPost(text: string, image: string | undefined, o: TgOpts): Promise<void> {
  const chat_id = process.env.TELEGRAM_CHAT_ID
  if (image) {
    const fits = text.length <= 1024 // Telegram 圖片說明上限 1024 字
    const res = await tg('sendPhoto', {
      chat_id,
      photo: image,
      disable_notification: o.silent,
      ...(fits ? { caption: text } : {}),
      ...(fits && o.button ? { reply_markup: { inline_keyboard: [[o.button]] } } : {}),
    })
    if (res.ok && fits) return
    if (!res.ok) console.error('[thai-news] sendPhoto failed', res.status, await res.text())
  }
  await sendText(text, o)
}

/** 「資料來源」放在最後的主題標籤上面 */
function withSource(text: string, outlets: string): string {
  const lines = text.trimEnd().split('\n')
  const last = lines[lines.length - 1]
  if (last.trim().startsWith('#')) return `${lines.slice(0, -1).join('\n').trimEnd()}\n\n資料來源：${outlets}\n${last}`
  return `${text.trimEnd()}\n\n資料來源：${outlets}`
}

function threadsUrl(text: string): string {
  return `https://www.threads.com/intent/post?text=${encodeURIComponent(text)}`
}

/** Telegram webhook 的驗證碼：由 Bot token 推出來，不用另外設環境變數 */
export function telegramWebhookSecret(): string {
  const token = process.env.TELEGRAM_BOT_TOKEN
  return token ? createHash('sha256').update(`thai-news-webhook:${token}`).digest('hex').slice(0, 48) : ''
}

export async function runThaiNews(opts: { hours?: number; dryRun?: boolean; silent?: boolean } = {}) {
  const { from, to } = newsWindow(Date.now(), opts.hours)
  const [all, state] = await Promise.all([Promise.all(FEEDS.map(fetchFeed)).then((r) => r.flat()), readState()])
  const recent = state.sent.filter((e) => e.at > to - KEEP_MS)
  const sentLinks = new Set(recent.flatMap((e) => e.links))
  const seen = new Set<string>()
  const items = all
    .filter((n) => n.title && n.link && n.published >= from && n.published < to)
    .filter((n) => !sentLinks.has(n.link))
    .filter((n) => !seen.has(n.link) && seen.add(n.link))
    .sort((a, b) => b.published - a.published)
    .slice(0, 300)

  const range = `${bkkTime(from)}～${bkkTime(to).slice(-5)}`
  const posts = items.length ? await writePosts(items, recent) : []

  // 每則找一張圖：先用 RSS 附的，沒有再去文章頁抓 og:image
  const images = await Promise.all(
    posts.map(async (p) => p.items.find((n) => n.image)?.image ?? (await ogImage(p.items[0].link))),
  )

  const bkkHour = new Date(to + BKK_OFFSET).getUTCHours()
  const silent = opts.silent ?? bkkHour <= 6
  const header = posts.length
    ? `🇹🇭 泰國新聞 ${range}，共 ${posts.length} 則（按「發到 Threads」會開啟 Threads 並帶入文字）`
    : `🇹🇭 泰國新聞 ${range}：這段時間沒有值得發的新聞（共掃過 ${items.length} 則）`
  const bodies = posts.map((p) => {
    const outlets = Array.from(new Set(p.items.map((n) => n.source))).join('、')
    return {
      message: `${p.text}\n\n來源：\n${p.items.map((n) => n.link).join('\n')}`,
      threads: withSource(p.text, outlets),
    }
  })

  if (!opts.dryRun) {
    await sendText(header, { silent })
    for (let i = 0; i < posts.length; i++) {
      await sendPost(bodies[i].message, images[i], { silent, button: { text: '📝 發到 Threads', url: threadsUrl(bodies[i].threads) } })
    }
    if (posts.length) {
      const now = Date.now()
      const next = [...recent, ...posts.map((p) => ({ at: now, title: p.title, links: p.items.map((n) => n.link) }))]
      // 訊息已經送出，紀錄寫不進去只記 log，不要讓整次推送顯示失敗
      await writeState(next, state.sha).catch((err) => console.error('[thai-news] writeState failed', err))
    }
  }
  return { range, scanned: items.length, skippedAsSent: sentLinks.size, silent, posts: posts.length, header, bodies, images }
}
