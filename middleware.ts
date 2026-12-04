import { NextRequest, NextResponse } from 'next/server'

// 不需登入即可呼叫的 API：
//  - /api/admin/auth：登入端點本身
//  - /api/photo：公開詳情頁/卡片的照片代理（CDN 快取）
//  - /api/telegram：Telegram Bot webhook，路由自己驗 secret_token 與聊天室
const PUBLIC_API = ['/api/admin/auth', '/api/photo', '/api/telegram']
const CRON_PATHS = ['/api/ig-sync', '/api/refresh-hours', '/api/thai-news']

async function sha256Hex(input: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input))
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('')
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl

  if (PUBLIC_API.some((p) => pathname === p || pathname.startsWith(p + '/'))) {
    return NextResponse.next()
  }

  // Vercel Cron 每天打這些路徑，會帶 Authorization: Bearer <CRON_SECRET>
  const cron = process.env.CRON_SECRET
  if (CRON_PATHS.includes(pathname) && cron && req.headers.get('authorization') === `Bearer ${cron}`) {
    return NextResponse.next()
  }

  const secret = process.env.ADMIN_PASSWORD
  const token = req.cookies.get('bkk_admin')?.value
  if (secret && token && token === (await sha256Hex(secret))) {
    return NextResponse.next()
  }

  return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
}

export const config = {
  // 只攔截 API；頁面（含 /admin 畫面）不受影響，後台 UI 仍由密碼登入
  matcher: ['/api/:path*'],
}
