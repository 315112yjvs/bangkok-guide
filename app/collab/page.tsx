import type { Metadata } from 'next'
import Link from 'next/link'
import { readVisibleLocations } from '@/lib/data'
import { visitStatus } from '@/lib/visit'
import { COLLAB_EMAIL, INSTAGRAM_HANDLE, INSTAGRAM_URL, IG_FOLLOWERS } from '@/lib/site'
import { CONTACT_URL } from '@/components/SiteFooter'
import { Icon } from '@/components/icons/Icon'

export const revalidate = 3600

const TITLE = '品牌合作・ติดต่องาน・Collab | 曼谷人 BKK LOCAL'
const DESC = '曼谷人 BKK LOCAL 合作頁：住在曼谷的台灣人，中文旁白實拍曼谷店家與品牌，受眾為台灣與華語旅客。Collaborations with Bangkok venues and Thai brands.'

export const metadata: Metadata = {
  title: { absolute: TITLE },
  description: DESC,
  alternates: { canonical: '/collab' },
  openGraph: { title: TITLE, description: DESC, type: 'website' },
}

// 一頁三語（中／泰／英）。只談店家、品牌合作，不放其他服務
const BLOCKS = [
  {
    lang: 'zh-TW', label: '中文',
    who: ['住在曼谷的台灣人，影片用中文旁白、本人不出鏡。', '受眾是要來曼谷的台灣與華語旅客。'],
    whatTitle: '可以合作的項目',
    what: ['店家、品牌實拍影片（IG Reels）', '網站地點頁收錄（含營業時間、交通、常見問題）', '一日路線置入'],
  },
  {
    lang: 'th', label: 'ภาษาไทย',
    who: ['คนไต้หวันที่อาศัยอยู่ในกรุงเทพฯ ทำคลิปพากย์ภาษาจีน ไม่ออกกล้อง', 'กลุ่มผู้ชมคือนักท่องเที่ยวชาวไต้หวันและผู้ใช้ภาษาจีนที่วางแผนมากรุงเทพฯ'],
    whatTitle: 'รูปแบบความร่วมมือ',
    what: ['ถ่ายคลิปรีวิวร้านหรือแบรนด์ (IG Reels)', 'ลงข้อมูลร้านบนเว็บไซต์ (เวลาเปิด การเดินทาง คำถามที่พบบ่อย)', 'ใส่ร้านในเส้นทางเที่ยวหนึ่งวัน'],
  },
  {
    lang: 'en', label: 'English',
    who: ['A Taiwanese creator living in Bangkok. Videos are narrated in Mandarin, off camera.', 'The audience is Taiwanese and Mandarin-speaking travellers heading to Bangkok.'],
    whatTitle: 'What we can do',
    what: ['Filmed features for venues and brands (IG Reels)', 'A listing on the website (hours, getting there, FAQ)', 'A stop in one of our day routes'],
  },
]

export default function CollabPage() {
  const all = readVisibleLocations()
  const filmed = all.filter((l) => visitStatus(l) === 'filmed').length

  // 數據區：只放真實數字。IG 追蹤數要在 lib/site.ts 填了才顯示
  const stats = [
    IG_FOLLOWERS ? { value: IG_FOLLOWERS.count.toLocaleString('en-US'), label: `IG 追蹤・ผู้ติดตาม IG・Followers（${IG_FOLLOWERS.asOf}）` } : null,
    { value: String(all.length), label: '網站收錄地點・สถานที่บนเว็บ・Places listed' },
    { value: String(filmed), label: '實拍影片・คลิปที่ถ่ายจริง・Filmed videos' },
    { value: '每週 Weekly', label: '更新頻率・อัปเดตทุกสัปดาห์・Updates' },
  ].filter((s): s is { value: string; label: string } => !!s)

  return (
    <main className="max-w-md lg:max-w-4xl mx-auto bg-white min-h-screen lg:border-x lg:border-line">
      <header className="px-5 pt-8 pb-7 lg:px-10 lg:pt-12 border-b border-line">
        <p className="text-[12px] font-bold tracking-[0.14em] text-brand mb-2">BKK LOCAL</p>
        <h1 className="font-liufen text-[30px] lg:text-[40px] text-ink leading-tight">品牌合作・ติดต่องาน・Collab</h1>
        <p className="text-[14px] text-muted mt-2">曼谷人 BKK LOCAL · @{INSTAGRAM_HANDLE}</p>
        <div className="mt-5 flex flex-col sm:flex-row gap-2.5">
          <a href={`mailto:${COLLAB_EMAIL}`} className="inline-flex items-center justify-center gap-2 text-[15px] font-bold text-white bg-brand hover:bg-brand-dark rounded-lg px-5 py-3 transition-colors break-all">
            {COLLAB_EMAIL}
          </a>
          <a href={CONTACT_URL} target="_blank" rel="noopener" className="inline-flex items-center justify-center gap-2 text-[15px] font-bold text-ink border border-line hover:border-ink/40 rounded-lg px-5 py-3 transition-colors">
            <Icon name="instagram" size={17} /> IG 私訊・DM
          </a>
        </div>
      </header>

      {/* 數據區 */}
      <section className="px-5 py-7 lg:px-10 border-b border-line" aria-labelledby="stats">
        <h2 id="stats" className="text-[12px] font-bold text-muted tracking-[0.08em] mb-3">數據・ข้อมูล・Numbers</h2>
        <dl className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {stats.map((s) => (
            <div key={s.label} className="rounded-lg border border-line p-3.5">
              <dd className="text-[22px] font-bold text-ink leading-tight">{s.value}</dd>
              <dt className="text-[11px] text-muted mt-1 leading-snug">{s.label}</dt>
            </div>
          ))}
        </dl>
      </section>

      {BLOCKS.map((b) => (
        <section key={b.lang} lang={b.lang} className="px-5 py-7 lg:px-10 border-b border-line">
          <h2 className="text-[12px] font-bold text-brand tracking-[0.08em] mb-3">{b.label}</h2>
          <div className="space-y-1.5 text-[15px] text-ink leading-relaxed">
            {b.who.map((t) => <p key={t}>{t}</p>)}
          </div>
          <h3 className="text-[14px] font-bold text-ink mt-5 mb-2">{b.whatTitle}</h3>
          <ul className="space-y-1.5">
            {b.what.map((t) => (
              <li key={t} className="flex gap-2 text-[14px] text-ink/85 leading-relaxed">
                <Icon name="check" size={16} className="shrink-0 mt-0.5 text-brand" /> {t}
              </li>
            ))}
          </ul>
        </section>
      ))}

      {/* 聯絡 */}
      <section className="px-5 py-8 lg:px-10 text-center">
        <h2 className="text-[16px] font-bold text-ink">聯絡・ติดต่อ・Contact</h2>
        <a href={`mailto:${COLLAB_EMAIL}`} className="block mt-2 text-[17px] font-bold text-brand hover:underline underline-offset-4 break-all">{COLLAB_EMAIL}</a>
        <a href={INSTAGRAM_URL} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 mt-2 text-[14px] text-ink/80 hover:text-brand">
          <Icon name="instagram" size={15} /> @{INSTAGRAM_HANDLE}
        </a>
        <p className="mt-6"><Link href="/" className="text-[13px] text-muted hover:text-ink">← 回首頁・กลับหน้าแรก・Home</Link></p>
      </section>
    </main>
  )
}
