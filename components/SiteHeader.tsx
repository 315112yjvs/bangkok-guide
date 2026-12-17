'use client'
import Link from 'next/link'
import Image from 'next/image'
import { useState, useEffect } from 'react'
import { usePathname } from 'next/navigation'
import { useLanguage } from '@/hooks/useLanguage'
import { LanguageToggle } from './LanguageToggle'
import { Icon, MIcon } from './icons/Icon'
import { CATEGORY_META } from '@/lib/collections'
import { INSTAGRAM_URL } from '@/lib/site'

// 全站固定頂欄（2026-12-17）：左 Logo，右側 本週話題、一日路線、區域、分類、曼谷日記、聯絡我們、IG。
// 手機版其他連結收進選單，「聯絡我們」與 IG 留在頂欄看得到。
// hasWeekly：後台有勾本週（且有理由、沒過期）時，「本週話題」連到首頁本週區；沒有才連話題爆紅清單
export function SiteHeader({ hasWeekly = false }: { hasWeekly?: boolean }) {
  const pathname = usePathname()
  const { lang, setLang } = useLanguage()
  const zh = lang === 'zh'
  const [open, setOpen] = useState(false)
  const [catOpen, setCatOpen] = useState(false)

  // 換頁就收起選單
  useEffect(() => { setOpen(false); setCatOpen(false) }, [pathname])

  if (pathname?.startsWith('/admin')) return null

  const links = [
    { href: hasWeekly ? '/#weekly' : '/theme/new', zh: '本週話題', en: 'This week' },
    { href: '/guide', zh: '一日路線', en: 'Day routes' },
    { href: '/#areas', zh: '區域', en: 'Areas' },
  ]
  const cats = Object.values(CATEGORY_META)
  const navCls = 'text-[13px] text-ink/80 hover:text-brand transition-colors whitespace-nowrap'

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-line">
      <div className="max-w-6xl mx-auto h-12 px-3 lg:px-6 flex items-center gap-3">
        <Link href="/" className="flex items-center gap-2 shrink-0" aria-label="曼谷人 BKK LOCAL 首頁">
          <Image src="/logo-circle.png" alt="" width={28} height={28} className="rounded-full" />
          <span className="font-liufen text-[18px] text-ink leading-none">曼谷人</span>
          <span className="text-[10px] font-bold tracking-[0.18em] text-muted leading-none hidden sm:inline">BKK LOCAL</span>
        </Link>

        {/* 桌機導覽 */}
        <nav aria-label={zh ? '主選單' : 'Main'} className="hidden lg:flex items-center gap-5 ml-auto">
          {links.map((l) => <Link key={l.href} href={l.href} className={navCls}>{zh ? l.zh : l.en}</Link>)}
          <div className="relative" onMouseLeave={() => setCatOpen(false)}>
            <button
              onClick={() => setCatOpen((v) => !v)}
              onMouseEnter={() => setCatOpen(true)}
              aria-expanded={catOpen}
              className={`${navCls} inline-flex items-center gap-0.5`}
            >
              {zh ? '分類' : 'Categories'} <Icon name="chevron-down" size={13} />
            </button>
            {catOpen && (
              <div className="absolute right-0 top-full pt-2">
                <ul className="w-44 bg-white border border-line rounded-lg py-1.5 shadow-sm">
                  {cats.map((c) => (
                    <li key={c.slug}>
                      <Link href={`/category/${c.slug}`} className="flex items-center gap-2 px-3 py-1.5 text-[13px] text-ink/80 hover:bg-paper hover:text-brand">
                        <MIcon name={c.icon} size={15} className="text-muted" /> {zh ? c.h1Zh.replace(/^曼谷/, '').replace(/推薦$/, '') : c.h1En}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <Link href="/diary" className={navCls}>{zh ? '曼谷日記' : 'Diary'}</Link>
        </nav>

        {/* 聯絡我們、IG：手機也留在頂欄 */}
        <div className="flex items-center gap-1 ml-auto lg:ml-3 shrink-0">
          <Link href="/contact" className="text-[12px] font-bold text-white bg-brand hover:bg-brand-dark rounded-full px-3 py-1.5 transition-colors">
            {zh ? '聯絡我們' : 'Contact'}
          </Link>
          <a href={INSTAGRAM_URL} target="_blank" rel="noopener" aria-label="Instagram @bkklocal555" className="w-9 h-9 flex items-center justify-center text-ink hover:text-brand transition-colors">
            <Icon name="instagram" size={19} />
          </a>
          <div className="hidden lg:block ml-1"><LanguageToggle lang={lang} setLang={setLang} tone="light" /></div>
          <button
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            aria-label={zh ? '選單' : 'Menu'}
            className="lg:hidden w-9 h-9 flex items-center justify-center text-ink"
          >
            {open ? <Icon name="x" size={20} /> : (
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16" /></svg>
            )}
          </button>
        </div>
      </div>

      {/* 手機選單 */}
      {open && (
        <nav aria-label={zh ? '主選單' : 'Main'} className="lg:hidden border-t border-line bg-white max-h-[calc(100vh-3rem)] overflow-y-auto">
          <ul className="px-4 py-2">
            {links.map((l) => (
              <li key={l.href}><Link href={l.href} className="block py-2.5 text-[15px] text-ink border-b border-line">{zh ? l.zh : l.en}</Link></li>
            ))}
            <li className="py-2.5 border-b border-line">
              <p className="text-[15px] text-ink mb-2">{zh ? '分類' : 'Categories'}</p>
              <div className="grid grid-cols-2 gap-1.5">
                {cats.map((c) => (
                  <Link key={c.slug} href={`/category/${c.slug}`} className="flex items-center gap-1.5 text-[13px] text-ink/80 border border-line rounded-lg px-2.5 py-2">
                    <MIcon name={c.icon} size={15} className="text-muted" /> {zh ? c.h1Zh.replace(/^曼谷/, '').replace(/推薦$/, '') : c.h1En}
                  </Link>
                ))}
              </div>
            </li>
            <li><Link href="/diary" className="block py-2.5 text-[15px] text-ink border-b border-line">{zh ? '曼谷日記' : 'Bangkok Diary'}</Link></li>
            <li className="py-3"><LanguageToggle lang={lang} setLang={setLang} tone="light" /></li>
          </ul>
        </nav>
      )}
    </header>
  )
}
