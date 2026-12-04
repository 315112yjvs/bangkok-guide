import { createHash, timingSafeEqual } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { waitUntil } from '@vercel/functions'
import { runThaiNews, telegramWebhookSecret } from '@/lib/thaiNews'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 300

// Telegram Bot 的 webhook：站主在 Telegram 傳「/news」或「/news 6」就立刻搜尋新聞。
// 驗證：Telegram 每次都會帶 setWebhook 時設的 secret_token，再加上只接受站主自己的聊天室。

const HELP = `可用指令：
/news　搜尋最近 2 小時的新聞
/news 6　搜尋最近 6 小時（最多 24）

推過的新聞不會重複推。`

async function reply(text: string) {
  await fetch(`https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ chat_id: process.env.TELEGRAM_CHAT_ID, text }),
  })
}

function sameSecret(got: string | null): boolean {
  const want = telegramWebhookSecret()
  if (!got || !want) return false
  const a = createHash('sha256').update(got).digest()
  const b = createHash('sha256').update(want).digest()
  return timingSafeEqual(a, b)
}

export async function POST(req: NextRequest) {
  if (!sameSecret(req.headers.get('x-telegram-bot-api-secret-token'))) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }
  const update = (await req.json().catch(() => ({}))) as { message?: { chat?: { id?: number }; text?: string } }
  const msg = update.message
  // 別人傳給 Bot 的訊息一律不理
  if (!msg?.text || String(msg.chat?.id) !== process.env.TELEGRAM_CHAT_ID) return NextResponse.json({ ok: true })

  const text = msg.text.trim()
  const m = text.match(/^(?:\/news(?:@\w+)?|新聞)\s*(\d+)?/i)
  if (!m) {
    await reply(HELP)
    return NextResponse.json({ ok: true })
  }

  const hours = Math.min(Math.max(Number(m[1]) || 2, 1), 24)
  await reply(`🔍 正在搜尋最近 ${hours} 小時的新聞，大約 1 到 2 分鐘…`)
  // 先回應 Telegram（不然它會以為失敗一直重送），搜尋在背景跑完
  waitUntil(
    runThaiNews({ hours, silent: false }).catch(async (err) => {
      console.error('[telegram] /news failed', err)
      await reply(`搜尋失敗：${err instanceof Error ? err.message : String(err)}`)
    }),
  )
  return NextResponse.json({ ok: true })
}
