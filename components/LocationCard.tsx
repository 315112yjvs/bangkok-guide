'use client'
import Image from 'next/image'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { navigateWithPhoto } from '@/lib/viewTransition'
import { useState, useRef, useEffect } from 'react'
import { IconPin } from './icons/CategoryIcons'
import type { Location, Source } from '@/lib/types'
import type { Lang } from '@/lib/i18n'
import { strings } from '@/lib/i18n'
import { buildMapsUrl } from '@/lib/maps'
import { photoUrl, photoPosition, FALLBACK_PHOTO } from '@/lib/photo'
import { Icon, MIcon } from './icons/Icon'
import { openStatus, openStatusText, openStatusClass } from '@/lib/openStatus'
import { useBangkokMinute } from '@/lib/useBangkokMinute'
import { visitStatus, VISIT_META, firstSentence, shortDate, isExpired } from '@/lib/visit'
import { getArea } from '@/lib/area'

// Inline SVG icons for source badges (no emoji)
const SOURCE_SVG: Record<Source, string> = {
  tiktok:     '<path d="M9 12a3 3 0 1 0 3 3V4a5 5 0 0 0 5 5" stroke="white" stroke-width="2" stroke-linecap="round" fill="none"/>',
  instagram:  '<rect x="2" y="2" width="20" height="20" rx="5" stroke="white" stroke-width="2" fill="none"/><circle cx="12" cy="12" r="4" stroke="white" stroke-width="2" fill="none"/><circle cx="17.5" cy="6.5" r="1" fill="white"/>',
  pantip:     '<path d="M4 4h16v12H4z M8 16l4 4 4-4" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  wongnai:    '<path d="M12 2C8 2 4 6 4 10c0 6 8 12 8 12s8-6 8-12c0-4-4-8-8-8z" stroke="white" stroke-width="2" fill="none"/><circle cx="12" cy="10" r="2.5" fill="white"/>',
  googlemaps: '<path d="M12 2C8.1 2 5 5.1 5 9c0 5.2 7 13 7 13s7-7.8 7-13c0-3.9-3.1-7-7-7z" fill="white"/><circle cx="12" cy="9" r="2.5" fill="currentColor"/>',
  media:      '<path d="M4 5h13v14H6a2 2 0 0 1-2-2V5zM17 9h3v8a2 2 0 0 1-2 2M8 9h5M8 13h5" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
  manual:     '<path d="M11 4H4v14h14v-7M18 2l-8 8M15 2h5v5" stroke="white" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/>',
}

const SOURCE_BADGE: Record<Source, { label: keyof typeof strings.zh; color: string }> = {
  tiktok:     { label: 'sourceTikTok',    color: 'bg-emerald-500' },
  instagram:  { label: 'sourceIG',        color: 'bg-purple-500' },
  pantip:     { label: 'sourcePantip',    color: 'bg-orange-500' },
  wongnai:    { label: 'sourceWongnai',   color: 'bg-red-500' },
  googlemaps: { label: 'sourceGoogleMaps',color: 'bg-blue-500' },
  media:      { label: 'sourceMedia',     color: 'bg-teal-500' },
  manual:     { label: 'sourceManual',    color: 'bg-amber-500' },
}



// videoCover：「曼谷人帶你去」用站主影片封面當卡片照片；其他地方維持店家原本的照片
// 卡片照片的尺寸提示（Vercel 依此縮圖）。地點頁轉場墊底的小圖用同一組，才會用到瀏覽器裡卡片那張快取
export const CARD_SIZES = '(max-width: 640px) 50vw, (max-width: 1024px) 33vw, 240px'

type Props = {
  location: Location; lang: Lang; distanceKm?: number; saved?: boolean; onToggleSave?: (id: string) => void
  compact?: boolean
  hideTag?: boolean        // 舊參數，保留相容（卡片已不顯示話題/私藏/經典標籤，改顯示到訪三級）
  videoCover?: boolean
  weekly?: boolean         // 首頁本週區：多顯示一行「為什麼這週紅」
  showVideoDate?: boolean  // 首頁拍過區：到訪標籤後面帶影片發布日期
}

// 全站統一卡片（2026-12-17 改版）：照片 4:3＋到訪標籤＋地點名＋曼谷人一句話＋「區域 · 車站 · 價位」小字。
// Google 評分縮成最小字、不顯示評論數：個人判斷要比評分顯眼。
export function LocationCard({ location, lang, distanceKm, saved: savedProp = false, onToggleSave, compact = false, videoCover = false, weekly = false, showVideoDate = false }: Props) {
  const router = useRouter()
  const minute = useBangkokMinute()
  const status = location.hours && minute !== null ? openStatus(location.hours, minute) : null

  // 沒有外部 onToggleSave（分類/主題/區域頁、地點頁的附近推薦）時，卡片自己讀寫 localStorage 收藏
  const [localSaved, setLocalSaved] = useState(false)
  useEffect(() => {
    if (onToggleSave) return
    try {
      const ids = JSON.parse(localStorage.getItem('saved_locations') ?? '[]') as string[]
      setLocalSaved(ids.includes(location.id))
    } catch { /* ignore */ }
  }, [onToggleSave, location.id])
  const saved = onToggleSave ? savedProp : localSaved

  function toggleSave(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    if (onToggleSave) { onToggleSave(location.id); return }
    try {
      const ids = JSON.parse(localStorage.getItem('saved_locations') ?? '[]') as string[]
      const next = localSaved ? ids.filter((x) => x !== location.id) : [...ids, location.id]
      localStorage.setItem('saved_locations', JSON.stringify(next))
      setLocalSaved(!localSaved)
    } catch { /* ignore */ }
  }

  const zh = lang === 'zh'
  const name = zh ? location.name_zh : location.name_en
  // 曼谷人一句話：伺服器算好的 card_line（verdict 優先，否則介紹第一句）；沒有就當場取第一句
  const line = zh
    ? (location.card_line_zh ?? (location.verdict?.trim() || firstSentence(location.description_zh, 'zh')))
    : (location.card_line_en ?? firstSentence(location.description_en, 'en'))

  const visit = visitStatus(location)
  const visitMeta = VISIT_META[visit]
  const area = getArea(location)
  const expiry = location.expiry_date && !isExpired(location) ? shortDate(location.expiry_date) : null

  const mapsUrl = buildMapsUrl(location)

  // 照片走 /api/photo 代理（CDN 快取、不外露 key）；載入失敗時換預設圖避免破圖
  const cover = (videoCover && location.video_cover) || location.photos[0]
  const photo = photoUrl(cover, 480)
  const [imgSrc, setImgSrc] = useState(photo)
  // 圖片載入失敗時先重試一次（冷快取/暫時性錯誤常一試就過），第二次才換預設圖
  const retried = useRef(false)
  function handleImgError() {
    if (!retried.current && photo.startsWith('/api/photo')) {
      retried.current = true
      setImgSrc(`${photo}&t=${Date.now()}`)
    } else if (imgSrc !== FALLBACK_PHOTO) {
      setImgSrc(FALLBACK_PHOTO)
    }
  }

  // 只在卡片接近可視範圍時才掛上圖片。瀏覽器原生的 lazy loading 對「橫向滑動、但垂直位置在畫面內」
  // 的卡片無效，首頁分區會一次抓很多張圖。
  const photoBox = useRef<HTMLDivElement>(null)
  const [nearView, setNearView] = useState(false)
  useEffect(() => {
    const el = photoBox.current
    if (!el || typeof IntersectionObserver === 'undefined') { setNearView(true); return }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setNearView(true); io.disconnect() }
    }, { rootMargin: '300px 200px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  // 第二行小字：區域 · 最近車站 · 價位（距離模式時距離放最前面）
  const meta = [
    distanceKm !== undefined ? (distanceKm < 1 ? `${Math.round(distanceKm * 1000)}m` : `${distanceKm.toFixed(1)}km`) : null,
    area !== 'Bangkok' ? area : null,
    location.station ?? null,
    location.price_range > 0 && location.category !== 'temple' ? '฿'.repeat(location.price_range) : null,
  ].filter(Boolean) as string[]

  const visitClass = visit === 'filmed'
    ? 'bg-ink/80 text-white'
    : visit === 'visited' ? 'bg-white text-brand' : 'bg-white/90 text-muted'

  return (
    <div className="card-press group relative flex flex-col h-full bg-white rounded-lg overflow-hidden border border-line hover:border-ink/30">
      {/* 整卡可點的連結鋪在上層（z-10）、互動按鈕疊更高（z-20）：
          避免 <a> 巢套 <a>（無效 HTML，會導致 hydration 失敗、整頁 client 重渲染） */}
      <Link
        href={`/location/${location.slug ?? location.id}`}
        aria-label={name}
        className="absolute inset-0 z-10 rounded-lg"
        onClick={(e) => {
          // 一般點擊才做照片轉場；新分頁開啟（⌘/Ctrl/中鍵）照瀏覽器原本的行為
          if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
          e.preventDefault()
          navigateWithPhoto(router, `/location/${location.slug ?? location.id}`, photoBox.current)
        }}
      />
      {/* Photo 4:3 */}
      <div ref={photoBox} className="relative aspect-[4/3] w-full shrink-0 overflow-hidden bg-paper">
        {nearView && <Image
          src={imgSrc}
          alt={name}
          fill
          className="object-cover"
          style={photoPosition(location.photo_focus, cover)}
          sizes={CARD_SIZES}
          onError={handleImgError}
        />}
        {/* 到訪標籤三級：拍過／去過／收藏待訪 */}
        <span className={`absolute top-2 left-2 inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded-sm ${visitClass}`}>
          {visit === 'filmed' && <Icon name="play" size={9} fill="currentColor" strokeWidth={0} />}
          {visit === 'visited' && <Icon name="check" size={10} />}
          {zh ? visitMeta.zh : visitMeta.en}
          {showVideoDate && visit === 'filmed' && location.featured_at && <span className="font-normal opacity-80">· {shortDate(location.featured_at)}</span>}
        </span>
        {/* 快閃、展覽：右上角標截止日 */}
        {expiry && (
          <span className="absolute top-2 right-2 text-[10px] font-bold bg-brand text-white px-1.5 py-0.5 rounded-sm">
            {zh ? `到 ${expiry}` : `Until ${expiry}`}
          </span>
        )}
      </div>

      <div className="p-2.5 flex flex-col flex-1">
        <h3 className="text-[14px] font-bold text-ink leading-tight line-clamp-1 mb-1">{name}</h3>

        {/* 本週區：為什麼這週紅 */}
        {weekly && location.weekly_reason && (
          <p className="text-[11px] font-bold text-brand leading-snug mb-1">{location.weekly_reason}</p>
        )}

        {/* 曼谷人一句話：整句顯示，不在句子中間截斷 */}
        {line && <p className="text-[12px] text-ink/75 leading-snug mb-1.5">{line}</p>}

        {/* 現在有沒有開 */}
        {location.hours && (
          <p className={`text-[10px] font-bold h-[15px] mb-1 line-clamp-1 ${status ? openStatusClass(status) : ''}`}>
            {status ? openStatusText(status, lang) : ''}
          </p>
        )}

        {/* Footer：區域 · 車站 · 價位 ＋ 收藏、導航 */}
        {meta.length > 0 && <p className="text-[11px] text-muted leading-snug mt-auto">{meta.join(' · ')}</p>}
        <div className={`flex items-center justify-between gap-1 ${meta.length > 0 ? '' : 'mt-auto'}`}>
          <p className="min-w-0 text-[9px] text-gray-400">
            {location.rating > 0 && location.category !== 'temple' ? `Google ${location.rating.toFixed(1)}` : ''}
          </p>
          <div className="flex items-center shrink-0">
            <button
              onClick={toggleSave}
              aria-label={saved ? (zh ? '取消收藏' : 'Unsave') : (zh ? '收藏' : 'Save')}
              aria-pressed={saved}
              className={`relative z-20 shrink-0 w-10 h-10 flex items-center justify-center rounded-lg transition-colors ${saved ? 'text-red-500' : 'text-gray-400 hover:text-ink'}`}
            >
              <span key={saved ? 'on' : 'off'} className={saved ? 'heart-pop' : ''}><Icon name="heart" size={18} fill={saved ? 'currentColor' : 'none'} /></span>
            </button>
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${strings[lang].navigate as string} — ${name}`}
              className="relative z-20 shrink-0 flex items-center justify-center gap-1 h-10 min-w-10 border border-line text-ink text-[10px] font-bold rounded-lg px-2 whitespace-nowrap hover:border-ink/40 transition-colors"
            >
              <IconPin size={15} className="shrink-0" />
              {!compact && (strings[lang].navigate as string)}
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}
