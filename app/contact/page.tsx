import type { Metadata } from 'next'
import Link from 'next/link'
import { COLLAB_EMAIL, INSTAGRAM_HANDLE } from '@/lib/site'
import { CONTACT_URL } from '@/components/SiteFooter'
import { Icon } from '@/components/icons/Icon'

const TITLE = '聯絡我們・ติดต่อเรา・Contact | 曼谷人 BKK LOCAL'
const DESC = '聯絡曼谷人 BKK LOCAL：來信或 IG 私訊 @bkklocal555。Contact BKK LOCAL by email or Instagram DM.'

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESC,
  alternates: { canonical: '/contact' },
  openGraph: { title: TITLE, description: DESC, type: 'website' },
}

// 單純的聯絡頁（中／泰／英）：只放信箱和 IG 私訊，不列合作項目
const LINES = [
  { lang: 'zh-TW', text: '有任何問題或想法，歡迎來信或 IG 私訊。' },
  { lang: 'th', text: 'มีคำถามหรือไอเดีย ติดต่อเราทางอีเมลหรือ DM ใน IG ได้เลย' },
  { lang: 'en', text: 'Questions or ideas? Email us or send a DM on Instagram.' },
]

export default function ContactPage() {
  return (
    <main className="max-w-md lg:max-w-2xl mx-auto bg-white min-h-screen lg:border-x lg:border-line">
      <section className="px-5 pt-10 pb-10 lg:px-10 lg:pt-14">
        <h1 className="text-[28px] lg:text-[34px] font-bold text-ink leading-tight">聯絡我們</h1>
        <p className="text-[14px] text-muted mt-1">ติดต่อเรา・Contact</p>

        <div className="mt-6 space-y-2">
          {LINES.map((l) => (
            <p key={l.lang} lang={l.lang} className="text-[15px] text-ink/85 leading-relaxed">{l.text}</p>
          ))}
        </div>

        <div className="mt-7 flex flex-col gap-2.5">
          <a href={`mailto:${COLLAB_EMAIL}`} className="inline-flex items-center justify-center text-[15px] font-bold text-white bg-brand hover:bg-brand-dark rounded-lg px-5 py-3 transition-colors break-all">
            {COLLAB_EMAIL}
          </a>
          <a href={CONTACT_URL} target="_blank" rel="noopener" className="inline-flex items-center justify-center gap-2 text-[15px] font-bold text-ink border border-line hover:border-ink/40 rounded-lg px-5 py-3 transition-colors">
            <Icon name="instagram" size={17} /> IG 私訊 @{INSTAGRAM_HANDLE}
          </a>
        </div>

        <p className="mt-10 text-center"><Link href="/" className="text-[13px] text-muted hover:text-ink">← 回首頁・Home</Link></p>
      </section>
    </main>
  )
}
