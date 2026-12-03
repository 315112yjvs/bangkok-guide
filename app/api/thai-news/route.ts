import { NextRequest, NextResponse } from 'next/server'
import { runThaiNews } from '@/lib/thaiNews'
import { withErrors } from '@/lib/apiError'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 300

// GET：Vercel Cron 每逢曼谷偶數點呼叫（middleware 已驗過 CRON_SECRET）
// 測試：?hours=6 改看過去 6 小時，?dry=1 只回傳內容不傳 Telegram
async function handleGET(req: NextRequest) {
  const q = req.nextUrl.searchParams
  const hours = Number(q.get('hours')) || undefined
  return NextResponse.json(await runThaiNews({ hours, dryRun: q.get('dry') === '1' }))
}

export const GET = withErrors(handleGET)
