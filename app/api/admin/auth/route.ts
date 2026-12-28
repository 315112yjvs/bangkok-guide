import { NextRequest, NextResponse } from 'next/server'
import { createHash, timingSafeEqual } from 'crypto'

// 防暴力猜密碼：同一個 IP 15 分鐘內錯 8 次就先鎖住。
// 記在函式實例的記憶體裡，換實例會歸零，所以只是第一道
const WINDOW_MS = 15 * 60 * 1000
const MAX_FAILS = 8
const fails = new Map<string, { count: number; until: number }>()

function samePassword(got: unknown, want: string): boolean {
  if (typeof got !== 'string') return false
  const h = (v: string) => createHash('sha256').update(v).digest()
  return timingSafeEqual(h(got), h(want))
}

// 登入成功後種一個 httpOnly cookie，middleware 會用它驗證所有後台 API。
// cookie 值放 ADMIN_PASSWORD 的 SHA-256，不存明碼。
export async function POST(req: NextRequest) {
  const ip = req.headers.get('x-real-ip') ?? 'unknown'
  const now = Date.now()
  fails.forEach((v, k) => { if (v.until <= now) fails.delete(k) })
  const rec = fails.get(ip)
  if (rec && rec.count >= MAX_FAILS) {
    return NextResponse.json({ ok: false, error: 'too many attempts' }, { status: 429 })
  }

  const body = (await req.json().catch(() => null)) as { password?: unknown } | null
  const secret = process.env.ADMIN_PASSWORD
  if (secret && samePassword(body?.password, secret)) {
    fails.delete(ip)
    const token = createHash('sha256').update(secret).digest('hex')
    const res = NextResponse.json({ ok: true })
    res.cookies.set('bkk_admin', token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production', // 本機 http 也能登入
      sameSite: 'lax',
      path: '/',
      maxAge: 60 * 60 * 24 * 30, // 30 天
    })
    return res
  }
  fails.set(ip, { count: (rec?.count ?? 0) + 1, until: now + WINDOW_MS })
  return NextResponse.json({ ok: false }, { status: 401 })
}
