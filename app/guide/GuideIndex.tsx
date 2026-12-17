'use client'
import { useLanguage } from '@/hooks/useLanguage'
import { RouteList } from '@/components/RouteList'
import { SiteFooter } from '@/components/SiteFooter'
import type { Location } from '@/lib/types'

export function GuideIndex({ locations }: { locations: Location[] }) {
  const { lang } = useLanguage()
  const zh = lang === 'zh'
  return (
    <div className="max-w-md lg:max-w-6xl mx-auto bg-white min-h-screen lg:border-x lg:border-line">
      <header className="px-4 pt-7 pb-6 lg:px-10 lg:pt-10 border-b border-line">
        <h1 className="font-liufen text-[28px] lg:text-[36px] text-ink leading-tight mb-2">{zh ? '一日路線' : 'Day routes'}</h1>
        <p className="text-muted text-[14px] leading-relaxed max-w-2xl">
          {zh ? '照順序走就好，每站附怎麼走、要準備什麼。' : 'Follow the stops in order. Each stop tells you how to get there and what to bring.'}
        </p>
      </header>
      <section className="px-4 pt-5 pb-10 lg:max-w-5xl lg:mx-auto">
        <RouteList lang={lang} locations={locations} />
      </section>
      <SiteFooter lang={lang} />
    </div>
  )
}
