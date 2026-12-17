import { permanentRedirect } from 'next/navigation'

// 2026-12-17 合作頁改成單純的「聯絡我們」（/contact），舊網址轉過去
export default function CollabRedirect() {
  permanentRedirect('/contact')
}
