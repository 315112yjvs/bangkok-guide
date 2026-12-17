'use client'
import { CARD_SIZES } from '@/components/LocationCard'
import { useState, useEffect, useLayoutEffect, useRef } from 'react'
import { markPhotoPageReady } from '@/lib/viewTransition'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import { IconPin } from '@/components/icons/CategoryIcons'
import { TempleGuide } from '@/components/TempleGuide'
import { TripCta } from '@/components/TripCta'
import { RouteBanner } from '@/components/RouteBanner'
import { routeOfStop } from '@/lib/templeRoutes'
import { Icon } from '@/components/icons/Icon'
import type { Location, LocationTag } from '@/lib/types'
import type { WeekHours, OpeningHours } from '@/lib/placeInfo'
import type { NearestStation } from '@/lib/transit'
import type { Faq } from '@/lib/faq'
import { useLanguage } from '@/hooks/useLanguage'
import { SocialEmbed } from '@/components/SocialEmbed'
import { visitStatus, VISIT_META } from '@/lib/visit'
import { INSTAGRAM_URL, INSTAGRAM_HANDLE } from '@/lib/site'
import { CONTACT_URL } from '@/components/SiteFooter'
import { buildMapsUrl, extractPlaceId } from '@/lib/maps'
import { photoUrl, photoPosition, FALLBACK_PHOTO } from '@/lib/photo'
import { TAG_ICON } from '@/components/icons/TagIcons'
import { LocationCard } from '@/components/LocationCard'
import { openStatus, openStatusText, openStatusClass } from '@/lib/openStatus'
import { useBangkokMinute } from '@/lib/useBangkokMinute'
import { resolveTag } from '@/lib/tags'

function extractThai(text: string): string | null {
  const thai = text.match(/[฀-๿][฀-๿\s]*/g)?.join(' ').trim()
  return thai && thai.length >= 3 ? thai : null
}

const TAG_META: Record<LocationTag, { emoji: string; zh: string; en: string; color: string }> = {
  trending:    { emoji: '🔥', zh: '話題爆紅', en: 'Trending',   color: 'bg-orange-500' },
  hidden_gem:  { emoji: '🗺', zh: '在地私藏', en: 'Hidden Gem', color: 'bg-emerald-600' },
  evergreen:   { emoji: '📌', zh: '經典必訪', en: 'Must Visit', color: 'bg-sky-500' },
}

const CATEGORY_LABEL: Record<string, { zh: string; en: string }> = {
  food:       { zh: '餐廳',   en: 'Restaurant' },
  cafe:       { zh: '咖啡廳', en: 'Cafe' },
  shopping:   { zh: '購物',   en: 'Shopping' },
  nightlife:  { zh: '夜生活', en: 'Nightlife' },
  hotel:      { zh: '飯店',   en: 'Hotel' },
  attraction: { zh: '景點',   en: 'Attraction' },
  temple:     { zh: '拜拜',   en: 'Temple' },
}

type Nearby = { location: Location; km: number }

type Props = {
  location: Location
  nearby?: Nearby[]
  hours?: OpeningHours | null
  station?: NearestStation | null
  faq?: Faq[]
}

const DAYS = { zh: ['週一', '週二', '週三', '週四', '週五', '週六', '週日'], en: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] }

// 把營業時間相同的連續幾天併成一列（例：週一至週五 11:00–22:00）
function groupHours(week: WeekHours, lang: 'zh' | 'en'): { days: string; hours: string; from: number; to: number }[] {
  const closed = lang === 'zh' ? '公休' : 'Closed'
  const text = week.map((d) => (d.length ? d.join(lang === 'zh' ? '、' : ', ') : closed))
  const rows: { days: string; hours: string; from: number; to: number }[] = []
  for (let i = 0; i < 7; i++) {
    const last = rows[rows.length - 1]
    if (last && last.hours === text[i] && last.to === i - 1) last.to = i
    else rows.push({ days: '', hours: text[i], from: i, to: i })
  }
  const d = DAYS[lang]
  for (const r of rows) {
    r.days = r.from === 0 && r.to === 6 ? (lang === 'zh' ? '每天' : 'Daily')
      : r.from === r.to ? d[r.from]
      : `${d[r.from]}${lang === 'zh' ? '至' : '–'}${d[r.to]}`
  }
  return rows
}

function embedMapSrc(location: Location, lang: 'zh' | 'en') {
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY
  if (!key) {
    const { lat, lng } = location
    return `https://www.openstreetmap.org/export/embed.html?bbox=${lng - 0.006}%2C${lat - 0.0035}%2C${lng + 0.006}%2C${lat + 0.0035}&layer=mapnik&marker=${lat}%2C${lng}`
  }
  // 有 place id 就用它，地圖上會標出店名；沒有就用座標
  const placeId = extractPlaceId(location.source_url)
  const q = placeId ? `place_id:${placeId}` : `${location.lat},${location.lng}`
  return `https://www.google.com/maps/embed/v1/place?key=${key}&q=${encodeURIComponent(q)}&zoom=16&language=${lang === 'zh' ? 'zh-TW' : 'en'}`
}

export function LocationDetail({ location, nearby = [], hours = null, station = null, faq = [] }: Props) {
  const router = useRouter()
  const { lang } = useLanguage()
  const [activePhoto, setActivePhotoRaw] = useState(0)
  // 換照片時記住上一張，新照片疊在上面淡入，不會閃一下灰底
  const [prevPhoto, setPrevPhoto] = useState<number | null>(null)
  function setActivePhoto(next: (i: number) => number) {
    setActivePhotoRaw((i) => { setPrevPhoto(i); return next(i) })
  }

  // 從卡片點進來的照片轉場：頁面畫好就通知轉場拍新畫面
  useLayoutEffect(() => { markPhotoPageReady() }, [])
  const [saved, setSaved] = useState(false)
  const [copied, setCopied] = useState(false)
  const [shared, setShared] = useState(false)

  // 這個分頁來過首頁就正常返回（保留捲動/篩選）；直接從外部分享連結進來的就導去首頁
  function goBack() {
    if (typeof window !== 'undefined' && sessionStorage.getItem('bkk_visited_home')) router.back()
    else router.push('/')
  }

  async function shareLocation() {
    const url = `https://www.bkk-local.com/location/${location.slug ?? location.id}`
    const text = lang === 'zh'
      ? `${name} — 曼谷人 BKK LOCAL 推薦`
      : `${name} — Recommended by BKK LOCAL`
    if (navigator.share) {
      await navigator.share({ title: name, text, url }).catch(() => {})
    } else {
      await navigator.clipboard.writeText(url)
      setShared(true)
      setTimeout(() => setShared(false), 1500)
    }
  }

  const thaiName = location.name_th ?? extractThai(location.name_en) ?? extractThai(location.name_zh)
  const thaiAddress = location.address_th

  const name = lang === 'zh' ? location.name_zh : location.name_en
  const desc = lang === 'zh' ? location.description_zh : location.description_en

  const mapsUrl = buildMapsUrl(location)

  // Load saved state
  useEffect(() => {
    try {
      const ids = JSON.parse(localStorage.getItem('saved_locations') ?? '[]') as string[]
      setSaved(ids.includes(location.id))
    } catch { /* ignore */ }
  }, [location.id])

  // 照片：用爬蟲時已存的 refs（不再即時打 Google Place Details 省費用）；全部走 /api/photo 代理
  const allRefs = location.photos.filter(Boolean)
  const allPhotos = allRefs.map((r) => photoUrl(r, 800))

  // 照片載入失敗（例如 Google 帳單停用導致 403）時換成預設圖，避免破圖
  const [brokenUrls, setBrokenUrls] = useState<Set<string>>(new Set())
  const srcOf = (url: string) => (brokenUrls.has(url) ? FALLBACK_PHOTO : url)
  const markBroken = (url: string) => setBrokenUrls((prev) => (prev.has(url) ? prev : new Set(prev).add(url)))

  function toggleSave() {
    try {
      const ids = JSON.parse(localStorage.getItem('saved_locations') ?? '[]') as string[]
      const next = saved ? ids.filter((x) => x !== location.id) : [...ids, location.id]
      localStorage.setItem('saved_locations', JSON.stringify(next))
      setSaved(!saved)
    } catch { /* ignore */ }
  }

  function copyThai() {
    const text = [thaiName, thaiAddress].filter(Boolean).join('\n')
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }

  const cleanDesc = desc?.replace(/^必點：[^。]*。\s*/, '') ?? ''

  // 今天是曼谷的星期幾（0=週一），用來標出今天的營業時間；只在瀏覽器端算，避免 SSR 與使用者時區不一致
  const minute = useBangkokMinute()
  const today = minute === null ? null : Math.floor(minute / 1440)
  const status = hours && minute !== null ? openStatus(hours.week, minute) : null

  // 手機上左右滑動切換照片（只認明顯的水平滑動，避免跟上下捲動打架）
  const touchStart = useRef<{ x: number; y: number } | null>(null)
  function onPhotoTouchEnd(e: React.TouchEvent) {
    const s = touchStart.current
    touchStart.current = null
    if (!s || allPhotos.length < 2) return
    const dx = e.changedTouches[0].clientX - s.x
    const dy = e.changedTouches[0].clientY - s.y
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.5) return
    setActivePhoto((i) => (i + (dx < 0 ? 1 : -1) + allPhotos.length) % allPhotos.length)
  }

  const listedAt = location.approved_at ? new Date(location.approved_at) : null
  const sectionTitle = 'text-[12px] font-bold text-muted mb-1.5 tracking-[0.08em]'

  return (
    <div className="max-w-md lg:max-w-5xl mx-auto bg-white min-h-screen lg:border-x lg:border-line">
      <div className="lg:grid lg:grid-cols-2 lg:gap-10 lg:p-8 lg:items-start">

        {/* 照片欄（桌機固定在左側） */}
        <div className="lg:sticky lg:top-20">
          <div
            // touch-pan-y：手指在照片上橫向滑時只換照片，頁面不會跟著上下晃；直向滑仍可捲動頁面
            className="relative w-full h-72 lg:h-[460px] bg-gray-100 lg:rounded-lg overflow-hidden touch-pan-y"
            onTouchStart={(e) => { touchStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY } }}
            onTouchEnd={onPhotoTouchEnd}
          >
            {/* 轉場落點：卡片照片會移動到這一塊 */}
            <div className="absolute inset-0" style={{ viewTransitionName: 'loc-photo' }}>
              {allPhotos.length > 0 ? (
                <>
                  {/* 底下先墊卡片用過的小圖（瀏覽器已快取），大圖還沒載完時轉場也有畫面 */}
                  {activePhoto === 0 && prevPhoto === null && (
                    <Image src={photoUrl(allRefs[0], 480)} alt="" fill className="object-cover" style={photoPosition(location.photo_focus, allRefs[0])} sizes={CARD_SIZES} aria-hidden />
                  )}
                  {prevPhoto !== null && prevPhoto !== activePhoto && (
                    <Image src={srcOf(allPhotos[prevPhoto])} alt="" fill className="object-cover" style={photoPosition(location.photo_focus, allRefs[prevPhoto])} sizes="(max-width: 768px) 100vw, 768px" aria-hidden />
                  )}
                  <Image
                    key={activePhoto}
                    src={srcOf(allPhotos[activePhoto] ?? allPhotos[0])}
                    alt={name}
                    fill
                    className={`object-cover ${prevPhoto !== null ? 'photo-fade' : ''}`}
                    style={photoPosition(location.photo_focus, allRefs[activePhoto] ?? allRefs[0])}
                    sizes="(max-width: 768px) 100vw, 768px"
                    priority
                    onError={() => markBroken(allPhotos[activePhoto] ?? allPhotos[0])}
                  />
                </>
              ) : (
                <div className="w-full h-full bg-gray-200" />
              )}
            </div>
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-black/20" />

            <button
              onClick={goBack}
              aria-label={lang === 'zh' ? '返回' : 'Back'}
              className="absolute top-4 left-4 w-10 h-10 rounded-full bg-black/45 flex items-center justify-center text-white hover:bg-black/65 tap"
            >
              {/* 返回用帶桿的箭頭，跟切換照片的 < > 區分開 */}
              <Icon name="arrow-left" size={19} />
            </button>

            <button
              onClick={shareLocation}
              aria-label={lang === 'zh' ? '分享' : 'Share'}
              className="absolute top-4 right-16 w-10 h-10 rounded-full bg-black/45 flex items-center justify-center hover:bg-black/65 tap"
            >
              {shared
                ? <Icon name="check" size={17} className="text-white" />
                : <Icon name="share" size={17} className="text-white" />
              }
            </button>

            <button
              onClick={toggleSave}
              aria-label={saved ? (lang === 'zh' ? '取消收藏' : 'Unsave') : (lang === 'zh' ? '收藏' : 'Save')}
              aria-pressed={saved}
              className="absolute top-4 right-4 w-10 h-10 rounded-full bg-black/45 flex items-center justify-center hover:bg-black/65 tap"
            >
              <Icon name="heart" size={17} fill={saved ? 'currentColor' : 'none'} className={saved ? 'text-red-500' : 'text-white'} />
            </button>

            {/* 只載入目前這一張；其他照片要滑到或按箭頭才會載入。
                以前有一排縮圖，等於每開一次地點頁就向 Google 抓 6 張照片 */}
            {allPhotos.length > 1 && (
              <>
                <button
                  onClick={() => setActivePhoto((i) => (i - 1 + allPhotos.length) % allPhotos.length)}
                  aria-label={lang === 'zh' ? '上一張照片' : 'Previous photo'}
                  className="absolute left-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/40 flex items-center justify-center text-white hover:bg-black/60 tap"
                >
                  <Icon name="chevron-left" size={18} />
                </button>
                <button
                  onClick={() => setActivePhoto((i) => (i + 1) % allPhotos.length)}
                  aria-label={lang === 'zh' ? '下一張照片' : 'Next photo'}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-black/40 flex items-center justify-center text-white hover:bg-black/60 tap"
                >
                  <Icon name="chevron-right" size={18} />
                </button>
              </>
            )}
            {/* 張數一律顯示，只有一張也寫 1 / 1，才不會以為是切換壞了 */}
            {allPhotos.length > 0 && (
              <span className="absolute bottom-4 right-4 text-[11px] font-bold bg-black/55 text-white px-2 py-1 rounded-sm">
                {activePhoto + 1} / {allPhotos.length}
              </span>
            )}

            {location.category !== 'temple' && (() => {
              const tag = resolveTag(location)
              const meta = TAG_META[tag]
              const TagIcon = TAG_ICON[tag]
              return (
                <span className="absolute bottom-4 left-4 inline-flex items-center gap-1 text-[11px] font-bold bg-white text-ink px-2 py-1 rounded-sm">
                  <TagIcon size={12} className="shrink-0 text-brand" /> {lang === 'zh' ? meta.zh : meta.en}
                </span>
              )
            })()}
          </div>
        </div>

        {/* 內容欄 */}
        <div className="px-4 lg:px-0 pt-4 lg:pt-0 pb-6 lg:pb-0">

          {(thaiName || thaiAddress) && (
            <div className="flex justify-end mb-1">
              <button
                onClick={copyThai}
                className="shrink-0 text-[11px] font-bold px-2 py-1 rounded-sm border border-line text-muted hover:text-ink hover:border-ink/40 transition-colors"
              >
                {copied ? (lang === 'zh' ? '已複製' : 'Copied!') : (lang === 'zh' ? '複製泰文店名（給司機看）' : 'Copy Thai name (for drivers)')}
              </button>
            </div>
          )}

          {/* 到訪三級：拍過／去過／收藏待訪 */}
          {(() => {
            const v = visitStatus(location)
            return (
              <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-1.5 py-0.5 rounded-sm ${v === 'filmed' ? 'bg-ink text-white' : v === 'visited' ? 'bg-brand-soft text-brand' : 'bg-paper text-muted'}`}>
                {v === 'filmed' && <Icon name="play" size={9} fill="currentColor" strokeWidth={0} />}
                {v === 'visited' && <Icon name="check" size={11} />}
                {lang === 'zh' ? VISIT_META[v].zh : VISIT_META[v].en}
              </span>
            )
          })()}
          <h1 className="font-liufen text-[26px] lg:text-[32px] text-ink leading-tight mt-1 mb-1.5">{name}</h1>
          {location.verdict?.trim() && lang === 'zh' && (
            <p className="text-[16px] font-bold text-brand mb-2">{location.verdict}</p>
          )}

          {/* 現在有沒有開：放在店名正下方，不用捲到營業時間表才知道 */}
          {hours && (
            <p className={`text-[13px] font-bold h-5 mb-1.5 ${status ? openStatusClass(status) : ''}`}>
              {status ? openStatusText(status, lang) : ''}
            </p>
          )}

          <div className="flex items-center gap-3 mb-5 pb-5 border-b border-line">
            <span className="inline-flex items-center gap-1 text-base font-bold text-ink"><Icon name="star" size={15} fill="currentColor" className="text-amber-500" /> {location.rating.toFixed(1)}</span>
            {location.reviews ? (
              <span className="text-sm text-muted -ml-1.5">
                {lang === 'zh' ? `${location.reviews.toLocaleString('en-US')} 則評論` : `${location.reviews.toLocaleString('en-US')} reviews`}
              </span>
            ) : null}
            {location.price_range > 0 && location.category !== 'temple' && (
              <span className="text-sm text-muted">{'฿'.repeat(location.price_range)}</span>
            )}
            <span className="text-sm text-muted">{CATEGORY_LABEL[location.category]?.[lang] ?? location.category}</span>
          </div>

          {/* 站主拍過這間：放在店名下方，一點就捲到影片 */}
          {location.social_embed_url && (
            <a
              href="#our-video"
              onClick={(e) => { e.preventDefault(); document.getElementById('our-video')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }}
              className="flex items-center gap-2 mb-5 -mt-1 px-3.5 py-2.5 rounded-lg bg-ink text-white text-[13px] font-bold hover:bg-ink/85 transition-colors"
            >
              <Icon name="play" size={13} fill="currentColor" strokeWidth={0} />
              {lang === 'zh' ? '看曼谷人怎麼拍這間' : 'Watch our video of this place'}
              <Icon name="chevron-down" size={14} className="ml-auto opacity-70" />
            </a>
          )}

          {location.curator_note && (
            <div className="mb-5 border-l-2 border-brand pl-4 py-1">
              <p className="text-[11px] font-bold text-brand tracking-wide mb-1">
                {lang === 'zh' ? '在地人怎麼說' : "Local's Take"}
              </p>
              <p className="text-[15px] text-ink leading-relaxed">{location.curator_note}</p>
            </div>
          )}

          {/* 適合誰／不適合誰 */}
          {lang === 'zh' && (location.suitable_for?.trim() || location.not_for?.trim()) && (
            <dl className="mb-6 grid gap-2 text-[14px] leading-relaxed">
              {location.suitable_for?.trim() && (
                <div className="flex gap-2"><dt className="shrink-0 font-bold text-emerald-700">適合</dt><dd className="text-ink/85">{location.suitable_for}</dd></div>
              )}
              {location.not_for?.trim() && (
                <div className="flex gap-2"><dt className="shrink-0 font-bold text-rose-700">不適合</dt><dd className="text-ink/85">{location.not_for}</dd></div>
              )}
            </dl>
          )}

          {cleanDesc && (
            <div className="mb-6">
              <h2 className={sectionTitle}>{lang === 'zh' ? '關於' : 'About'}</h2>
              <p className="text-[15px] text-ink/85 leading-[1.75]">{cleanDesc}</p>
            </div>
          )}

          {(() => {
            const r = routeOfStop(location.id)
            return r ? <RouteBanner lang={lang} route={r.route} stop={r.index} className="mb-6" /> : null
          })()}

          {location.temple && <TempleGuide temple={location.temple} lang={lang} sectionTitle={sectionTitle} />}

          {(location.highlights?.length ?? 0) > 0 && (
            <div className="mb-6">
              <h2 className={sectionTitle}>{lang === 'zh' ? '必點' : 'Must Try'}</h2>
              <div className="flex flex-wrap gap-2">
                {location.highlights!.map((h) => (
                  <span key={h} className="text-[12px] text-ink border border-line px-2.5 py-1 rounded-sm">{h}</span>
                ))}
              </div>
            </div>
          )}

          {/* 營業時間（來源 Google，30 天更新一次） */}
          {hours && (
            <div className="mb-6">
              <h2 className={sectionTitle}>{lang === 'zh' ? '營業時間' : 'Hours'}</h2>
              {hours.week === 'always' ? (
                <p className="text-[14px] text-ink">{lang === 'zh' ? '24 小時營業' : 'Open 24 hours'}</p>
              ) : (
                <dl className="text-[14px]">
                  {groupHours(hours.week, lang).map((r) => {
                    const isToday = today !== null && today >= r.from && today <= r.to
                    return (
                      <div key={r.from} className={`flex gap-4 py-0.5 ${isToday ? 'text-ink font-bold' : 'text-ink/75'}`}>
                        <dt className="w-24 shrink-0">{r.days}{isToday ? (lang === 'zh' ? '（今天）' : ' (today)') : ''}</dt>
                        <dd>{r.hours}</dd>
                      </div>
                    )
                  })}
                </dl>
              )}
              <p className="text-[11px] text-muted mt-1.5">
                {lang === 'zh'
                  ? `取自 Google 地圖，${new Date(hours.checkedAt).getMonth() + 1} 月更新。節日可能調整，出發前建議再確認。`
                  : `From Google Maps, updated ${new Date(hours.checkedAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}. Hours may change on holidays.`}
              </p>
            </div>
          )}

          {(location.address || station) && (
            <div className="mb-6">
              <h2 className={sectionTitle}>{lang === 'zh' ? '怎麼去' : 'Getting there'}</h2>
              {station && (
                <p className="text-[14px] text-ink mb-1">
                  {station.sys === 'ARL' ? (lang === 'zh' ? '機場快線' : 'Airport Rail Link') : station.sys} {station.name}
                  <span className="text-muted">
                    {lang === 'zh' ? `　步行約 ${station.walkMinutes} 分鐘（直線 ${station.meters} 公尺）` : ` · about ${station.walkMinutes} min walk (${station.meters} m)`}
                  </span>
                </p>
              )}
              {location.address && <p className="text-[13px] text-ink/75 leading-relaxed">{location.address}</p>}
              {/* 位置地圖（Google Maps Embed API，免費、不限次數）。整塊是一個連結，點了開 Google Maps；
                  地圖本身不接收觸控，避免在手機上滑頁面時被地圖攔住。沒有金鑰時退回 OpenStreetMap */}
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={lang === 'zh' ? '在 Google Maps 開啟這個位置' : 'Open this location in Google Maps'}
                className="block relative mt-3 h-52 rounded-lg overflow-hidden border border-line bg-paper isolate [transform:translateZ(0)]"
              >
                <iframe
                  title={lang === 'zh' ? '位置地圖' : 'Location map'}
                  loading="lazy"
                  tabIndex={-1}
                  className="absolute -inset-px w-[calc(100%+2px)] h-[calc(100%+2px)] border-0 pointer-events-none"
                  src={embedMapSrc(location, lang)}
                />
              </a>
              {station && (
                <p className="text-[11px] text-muted mt-1.5">
                  {lang === 'zh' ? '步行時間依直線距離估算。車站位置 © OpenStreetMap 貢獻者。' : 'Walking time estimated from straight-line distance. Station data © OpenStreetMap contributors.'}
                </p>
              )}
              {thaiAddress && <p className="text-[13px] text-muted mt-0.5">{thaiAddress}</p>}
            </div>
          )}

          {location.social_embed_url && (
            <div id="our-video" className="mb-6 scroll-mt-4">
              <h2 className="text-[12px] font-bold text-muted mb-2.5 tracking-[0.08em]">{lang === 'zh' ? '曼谷人拍的影片' : 'Our Video'}</h2>
              <SocialEmbed url={location.social_embed_url} />
            </div>
          )}

          {/* 常見問題：由地址、車站、營業時間等資料自動產生，同時輸出 FAQPage 結構化資料 */}
          {faq.length > 0 && (
            <div className="mb-6">
              <h2 className={sectionTitle}>常見問題</h2>
              <dl className="divide-y divide-line border-y border-line">
                {faq.map((f) => (
                  <div key={f.q} className="py-3">
                    <dt className="text-[14px] font-bold text-ink mb-1">{f.q}</dt>
                    <dd className="text-[13px] text-ink/80 leading-relaxed">{f.a}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {/* 追蹤 IG：有影片的店放在影片下面，沒影片的店也放一個小連結 */}
          <a
            href={INSTAGRAM_URL}
            target="_blank"
            rel="noopener"
            className="flex items-center gap-3 mb-6 px-4 py-3 rounded-lg border border-line hover:border-ink/30 transition-colors"
          >
            <Icon name="instagram" size={22} className="text-brand shrink-0" />
            <span className="flex-1 min-w-0">
              <span className="block text-[14px] font-bold text-ink">{lang === 'zh' ? '在 IG 看更多曼谷人影片' : 'More Bangkok videos on Instagram'}</span>
              <span className="block text-[12px] text-muted">@{INSTAGRAM_HANDLE}</span>
            </span>
            <span className="text-[12px] font-bold text-brand shrink-0">{lang === 'zh' ? '追蹤' : 'Follow'} →</span>
          </a>

          <TripCta lang={lang} />

          {listedAt && (
            <p className="text-[12px] text-muted mb-6">
              {lang === 'zh'
                ? `收錄於 ${listedAt.getFullYear()} 年 ${listedAt.getMonth() + 1} 月`
                : `Listed ${listedAt.toLocaleDateString('en-US', { year: 'numeric', month: 'short' })}`}
            </p>
          )}

          {/* 店家資訊更正入口 */}
          <p className="text-[12px] text-muted mb-6">
            {lang === 'zh' ? '營業時間或資訊有誤？' : 'Something out of date? '}
            <a href={CONTACT_URL} target="_blank" rel="noopener" className="text-brand font-bold hover:underline underline-offset-4">
              {lang === 'zh' ? 'IG 私訊告訴我們' : 'Let us know on Instagram'}
            </a>
          </p>

          {/* 桌機：導航按鈕放在內容欄裡 */}
          <a
            href={mapsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hidden lg:flex items-center justify-center gap-2 w-full py-3.5 bg-brand text-white font-bold text-[15px] rounded-lg hover:bg-brand-dark tap"
          >
            <IconPin size={16} />
            {lang === 'zh' ? '在 Google Maps 導航' : 'Navigate with Google Maps'}
          </a>
        </div>
      </div>

      {/* 附近還有：看完這家可以順路去的其他地點 */}
      {nearby.length > 0 && (
        <div className="px-4 lg:px-8 pt-6 pb-6 lg:pb-10 border-t border-line">
          <h2 className="text-[12px] font-bold text-muted mb-2.5 tracking-[0.08em]">{lang === 'zh' ? '附近還有' : 'Also nearby'}</h2>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {nearby.map((n) => (
              <LocationCard key={n.location.id} location={n.location} lang={lang} distanceKm={n.km} compact />
            ))}
          </div>
        </div>
      )}

      {/* 手機：底部固定導航按鈕（上面留一段空白，內容才不會被按鈕蓋住） */}
      <div className="h-24 lg:hidden" />
      <div className="lg:hidden fixed bottom-0 left-1/2 -translate-x-1/2 z-30 w-full max-w-md px-4 pb-6 pt-3 bg-white border-t border-line">
        <a
          href={mapsUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center gap-2 w-full py-3.5 bg-brand text-white font-bold text-[15px] rounded-lg hover:bg-brand-dark tap"
        >
          <IconPin size={16} />
          {lang === 'zh' ? '在 Google Maps 導航' : 'Navigate with Google Maps'}
        </a>
      </div>
    </div>
  )
}
