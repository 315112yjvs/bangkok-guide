import type { Lang } from '@/lib/i18n'
import Link from 'next/link'
import { INSTAGRAM_HANDLE, COLLAB_EMAIL } from '@/lib/site'

// 頁尾聯絡入口：店家資訊更正、投稿與合作都走 IG 私訊（站主目前只用 IG 聯絡）
export const CONTACT_URL = `https://ig.me/m/${INSTAGRAM_HANDLE}`

export function SiteFooter({ lang }: { lang: Lang }) {
  const zh = lang === 'zh'
  return (
    <footer className="border-t border-line px-4 py-8 text-center text-[12px] text-muted">
      <p className="font-bold text-ink">{zh ? '店家資訊更正、投稿與合作' : 'Corrections, tips & partnerships'}</p>
      <p className="mt-1">
        {zh ? '歡迎 IG 私訊 ' : 'Send us a DM on Instagram '}
        <a href={CONTACT_URL} target="_blank" rel="noopener" className="text-brand font-bold hover:underline underline-offset-4">
          @{INSTAGRAM_HANDLE}
        </a>
      </p>
      <p className="mt-2">
        <Link href="/collab" className="text-brand font-bold hover:underline underline-offset-4">{zh ? '品牌合作' : 'Collab'}</Link>
        <span className="mx-1.5 text-line">·</span>
        <a href={`mailto:${COLLAB_EMAIL}`} className="hover:text-ink">{COLLAB_EMAIL}</a>
      </p>
      <p className="mt-3 text-[11px] text-gray-400">© {new Date().getFullYear()} 曼谷人 BKK LOCAL</p>
    </footer>
  )
}
