'use client'
import { useState, useMemo, useEffect, useRef } from 'react'
import Image from 'next/image'
import { useLanguage } from '@/hooks/useLanguage'
import { strings } from '@/lib/i18n'
import { SiteFooter, CONTACT_URL } from '@/components/SiteFooter'
import { CategoryTabs, type HomeTab } from '@/components/CategoryTabs'
import { RouteList } from '@/components/RouteList'
import { isHiddenCategory, INSTAGRAM_URL, INSTAGRAM_HANDLE, COLLAB_EMAIL } from '@/lib/site'
import { ShareListBar } from '@/components/ShareListBar'
import { TAG_ICON } from '@/components/icons/TagIcons'
import { LANDMARKS, type Landmark } from '@/lib/landmarks'
import { haversineKm } from '@/lib/geo'
import { expandQuery } from '@/lib/searchTerms'
import { Icon, MIcon } from '@/components/icons/Icon'
import { LocationCard } from '@/components/LocationCard'
import { openStatus } from '@/lib/openStatus'
import { useBangkokMinute } from '@/lib/useBangkokMinute'
import { DragScroll } from '@/components/DragScroll'
import { LocationMap } from '@/components/LocationMap'
import { Reveal } from '@/components/Reveal'
import { getArea } from '@/lib/area'
import Link from 'next/link'
import { TripCta } from '@/components/TripCta'
import { tripEnabled } from '@/lib/site'
import type { DiaryEntry } from '@/lib/diary'
import type { Location, Category, LocationTag } from '@/lib/types'
import { resolveTag } from '@/lib/tags'
import type { HomeData } from '@/lib/home'
import { photoUrl, photoPosition, FALLBACK_PHOTO } from '@/lib/photo'

// initialLocations：首頁分區用得到的店（約 40 間）。完整清單（搜尋、分類、地圖、展開全部用）
// 等使用者真的要用時才從 /cards.json 載入，首頁 HTML 不用一次帶 500 多間店的資料
type Props = {
  initialLocations: Location[]
  home: HomeData
  counts: Partial<Record<Category | 'all', number>>
  areaNames: string[]
  diary?: DiaryEntry[]
}

const TAG_META: Record<LocationTag, { emoji: string; zh: string; en: string; color: string }> = {
  trending:    { emoji: '🔥', zh: '話題爆紅', en: 'Trending Now',    color: 'from-orange-600 to-amber-500' },
  hidden_gem:  { emoji: '🗺', zh: '在地私藏', en: 'Hidden Gems',     color: 'from-emerald-700 to-teal-500' },
  evergreen:   { emoji: '📌', zh: '經典必訪', en: 'Must Visit',      color: 'from-blue-700 to-sky-500' },
}

const TAG_ORDER: LocationTag[] = ['trending', 'hidden_gem', 'evergreen']

// 爆紅時間（沒有就用上架時間）新到舊
const trendTime = (l: Location) => new Date(l.trending_at ?? l.approved_at ?? 0).getTime()
const byNewestTrending = (items: Location[]) => [...items].sort((a, b) => trendTime(b) - trendTime(a))
// 曼谷人帶你去：勾選時間新到舊
const byNewestFeatured = (items: Location[]) =>
  [...items].sort((a, b) => new Date(b.featured_at ?? 0).getTime() - new Date(a.featured_at ?? 0).getTime())

// 篩選/搜尋的網格視圖一次顯示幾筆（其餘按「載入更多」），避免一次渲染上百張卡片
const GRID_PAGE = 30
// 首頁在地私藏、經典必訪先顯示幾個，其餘折疊
const FOLD_LIMIT = 12
// 每按一次「再看」多顯示幾個
const FOLD_STEP = 24

type SpecialFilter = 'all' | 'nearby' | 'saved' | 'featured'

const AREA_LIMIT = 8

export function PublicHomepage({ initialLocations, home, counts, areaNames, diary = [] }: Props) {
  const [fullLocations, setFullLocations] = useState<Location[] | null>(null)
  const fullRequested = useRef(false)
  const [fullError, setFullError] = useState(false)
  function loadFull() {
    if (fullRequested.current) return
    fullRequested.current = true
    setFullError(false)
    fetch('/cards.json')
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() })
      .then((data: Location[]) => setFullLocations(data))
      .catch(() => { fullRequested.current = false; setFullError(true) })
  }
  const locations = fullLocations ?? initialLocations
  const { lang } = useLanguage()
  const zh = lang === 'zh'
  const [activeCategory, setActiveCategory] = useState<HomeTab>('all')
  const [activeTag, setActiveTag] = useState<LocationTag | 'all'>('all')
  const [activeArea, setActiveArea] = useState<string>('all')
  // 區域選項依店家數排序，先列前幾個熱門區域，其他收在「更多區域」
  const [showAllAreas, setShowAllAreas] = useState(false)
  const [specialFilter, setSpecialFilter] = useState<SpecialFilter>('all')
  const [query, setQuery] = useState('')
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null)
  const [landmark, setLandmark] = useState<Landmark | null>(null)
  // 附近的中心點：選了地標就用地標座標，否則用 GPS
  // 切換分類時讓內容區淡入一次。不用 key 重掛元件：重掛的瞬間頁面變矮，捲動位置會跳掉
  const tabFadeRef = useRef<HTMLDivElement>(null)
  const firstTabRender = useRef(true)
  useEffect(() => {
    if (firstTabRender.current) { firstTabRender.current = false; return }
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    tabFadeRef.current?.animate(
      [{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }],
      { duration: 360, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    )
  }, [activeCategory])

  const nearbyAnchor = landmark ? { lat: landmark.lat, lng: landmark.lng } : userLocation
  const [locating, setLocating] = useState(false)
  // 定位失敗（拒絕權限/逾時/不支援）：提示改選地標，不要讓「附近」按了沒反應
  const [geoError, setGeoError] = useState(false)
  // 分類/篩選列的位置：按「看全部」時捲回這裡
  const filterRef = useRef<HTMLDivElement>(null)
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set())
  const [mapExpanded, setMapExpanded] = useState(false)
  // 地圖只在使用者開過後才掛載，避免每次進首頁就載入 Google 地圖（省 Dynamic Maps 用量）
  const [mapEverOpened, setMapEverOpened] = useState(false)
  // 網格視圖目前顯示的筆數（篩選/搜尋條件一變就重置回第一頁）
  const [gridLimit, setGridLimit] = useState(GRID_PAGE)
  // 區域列預設收起（手機第一個畫面要先看到店家），按「區域」才展開；已選了區域就保持展開
  const [areaOpen, setAreaOpen] = useState(false)
  // 篩選結果的排序
  // 只看現在有開的店（沒有營業時間資料的店無法判斷，開啟時不列出）
  const [openNow, setOpenNow] = useState(false)
  const minute = useBangkokMinute()
  const [sortBy, setSortBy] = useState<'default' | 'distance'>('default')
  const searchRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const ids: string[] = JSON.parse(localStorage.getItem('saved_locations') ?? '[]')
    setSavedIds(new Set(ids))
    // 標記「這個分頁來過首頁」，地點頁的返回鈕用它判斷要 router.back() 還是回首頁
    try { sessionStorage.setItem('bkk_visited_home', '1') } catch {}
  }, [])

  // 進地點頁再返回時，還原先前的篩選狀態（含「附近」的定位座標），
  // 不然元件重新掛載會重置回「全部」。用 sessionStorage 限本次造訪。
  const FILTER_KEY = 'bkk_home_filters'
  const skipFirstSave = useRef(true)
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(FILTER_KEY) ?? 'null')
      if (saved) {
        if (saved.specialFilter) setSpecialFilter(saved.specialFilter)
        if (saved.activeCategory && !isHiddenCategory(saved.activeCategory)) setActiveCategory(saved.activeCategory)
        if (saved.activeTag) setActiveTag(saved.activeTag)
        if (saved.activeArea) setActiveArea(saved.activeArea)
        if (saved.query) setQuery(saved.query)
        if (saved.userLocation) setUserLocation(saved.userLocation)
        if (saved.landmark) setLandmark(saved.landmark)
      }
    } catch {}
  }, [])

  useEffect(() => {
    // 跳過掛載時的第一次（避免用預設值覆蓋掉剛還原的內容）
    if (skipFirstSave.current) { skipFirstSave.current = false; return }
    try {
      sessionStorage.setItem(FILTER_KEY, JSON.stringify({
        specialFilter, activeCategory, activeTag, activeArea, query, userLocation, landmark,
      }))
    } catch {}
  }, [specialFilter, activeCategory, activeTag, activeArea, query, userLocation, landmark])

  useEffect(() => {
    if (specialFilter === 'nearby') { setMapExpanded(true); setMapEverOpened(true) }
  }, [specialFilter])

  // 篩選/搜尋條件一變，網格視圖回到第一頁
  useEffect(() => {
    setGridLimit(GRID_PAGE)
  }, [activeCategory, activeTag, activeArea, specialFilter, query, landmark, openNow])

  function handleToggleSave(id: string) {
    setSavedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      localStorage.setItem('saved_locations', JSON.stringify(Array.from(next)))
      return next
    })
  }

  function requestLocation() {
    setLandmark(null) // GPS 附近：清掉地標
    setGeoError(false)
    if (userLocation) { setSpecialFilter('nearby'); return }
    if (!navigator.geolocation) { setGeoError(true); return }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude })
        setLocating(false)
        setSpecialFilter('nearby')
      },
      () => { setLocating(false); setGeoError(true) },
      { timeout: 10000 }
    )
  }

  function pickLandmark(lm: Landmark) {
    setGeoError(false)
    if (landmark?.id === lm.id) { setLandmark(null); setSpecialFilter('all'); return }
    setLandmark(lm)
    setSpecialFilter('nearby')
  }

  const filtered = useMemo(() => {
    // 中文搜尋詞展開成英文/泰文寫法（搜「燒肉」也找得到 Mookata）
    const terms = expandQuery(query)
    const base = locations.filter((loc) => {
      const matchCat = activeCategory === 'all' || activeCategory === 'routes' || loc.category === activeCategory
      const matchTag = activeTag === 'all' || resolveTag(loc) === activeTag
      const matchArea = activeArea === 'all' || getArea(loc) === activeArea
      const matchSpecial =
        specialFilter === 'all' ||
        specialFilter === 'nearby' ||
        (specialFilter === 'saved' && savedIds.has(loc.id)) ||
        (specialFilter === 'featured' && !!loc.featured)
      const haystack = terms.length
        ? [loc.name_zh, loc.name_en, loc.description_zh, loc.description_en, loc.address, getArea(loc), ...(loc.highlights ?? []), loc.temple ? `拜拜 廟 temple ${loc.temple.deity_zh}` : '', ...(loc.temple?.wishes_zh ?? [])].join('\n').toLowerCase()
        : ''
      const matchSearch = terms.length === 0 || terms.some((t) => haystack.includes(t))
      const matchOpen = !openNow || minute === null || (!!loc.hours && openStatus(loc.hours, minute).open)
      return matchCat && matchTag && matchArea && matchSpecial && matchSearch && matchOpen
    })
    if (specialFilter === 'nearby' && nearbyAnchor) {
      return [...base]
        .filter((l) => haversineKm(nearbyAnchor.lat, nearbyAnchor.lng, l.lat, l.lng) <= 5)
        .sort((a, b) =>
          haversineKm(nearbyAnchor.lat, nearbyAnchor.lng, a.lat, a.lng) -
          haversineKm(nearbyAnchor.lat, nearbyAnchor.lng, b.lat, b.lng)
        )
    }
    return base
  }, [locations, activeCategory, activeTag, activeArea, specialFilter, query, userLocation, landmark, savedIds, openNow, minute])

  // 區域篩選列與分類頁籤的數字由伺服器算好（完整清單還沒載入時也正確）
  const areas = areaNames
  const categoryCounts = counts

  // 拜拜只有十幾間，不拆成四個分區，直接列成一整個網格
  // 沒有任何篩選時顯示「編輯台」分區；選了分類、標籤、區域或搜尋就改成網格結果
  const showSections = specialFilter === 'all' && activeTag === 'all' && activeArea === 'all' && !query && !openNow && activeCategory === 'all'
  // 離開編輯台（搜尋、篩選、分類、一日路線頁籤）或打開地圖，就載入完整清單
  const needFull = !showSections || mapEverOpened
  useEffect(() => { if (needFull) loadFull() }, [needFull]) // eslint-disable-line react-hooks/exhaustive-deps
  const fullLoading = needFull && !fullLocations
  // 一日路線頁籤：列路線卡片（有輸入搜尋字時改回一般搜尋結果）
  const showRoutes = activeCategory === 'routes' && !query

  // 篩選結果的排序：預設順序（附近模式已由近到遠）、評分高到低、距離近到遠（要有定位或地標才有）
  const gridItems = useMemo(() => {
    if (sortBy === 'distance' && nearbyAnchor) {
      return [...filtered].sort((a, b) =>
        haversineKm(nearbyAnchor.lat, nearbyAnchor.lng, a.lat, a.lng) - haversineKm(nearbyAnchor.lat, nearbyAnchor.lng, b.lat, b.lng))
    }
    if (specialFilter === 'featured') return byNewestFeatured(filtered)
    if (activeTag === 'trending') return byNewestTrending(filtered)
    return filtered
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtered, sortBy, userLocation, landmark, activeTag, specialFilter])

  const byId = useMemo(() => new Map(locations.map((l) => [l.id, l])), [locations])
  const pick = (ids: string[]) => ids.map((id) => byId.get(id)).filter((l): l is Location => !!l)
  const weeklyItems = pick(home.weekly)
  const filmedItems = pick(home.filmed)

  // 分區標題：語意化 h2，旁邊可帶小字（更新日期等）
  const sectionHead = (title: string, sub?: string, aside?: React.ReactNode) => (
    <div className="flex items-end justify-between gap-3 px-4 lg:px-6 mb-3">
      <div className="min-w-0">
        <h2 className="font-liufen text-[21px] lg:text-[26px] text-ink leading-tight">{title}</h2>
        {sub && <p className="text-[12px] text-muted mt-1">{sub}</p>}
      </div>
      {aside}
    </div>
  )

  // 卡片列：手機橫向滑動（露出下一張的邊暗示可滑），桌機排成網格
  const cardRow = (items: Location[], opts: { weekly?: boolean; videoDate?: boolean; cols?: 3 | 6 } = {}) => (
    <DragScroll className={`flex gap-3 overflow-x-auto no-scrollbar snap-x snap-mandatory scroll-px-4 px-4 pb-1 lg:grid lg:overflow-visible lg:px-6 lg:snap-none ${opts.cols === 6 ? 'lg:grid-cols-6' : 'lg:grid-cols-3'}`}>
      {items.map((loc, i) => (
        <Reveal key={loc.id} delay={i < 5 ? i * 70 : 0} className="shrink-0 w-[46%] sm:w-52 lg:w-auto snap-start">
          <LocationCard
            location={loc}
            lang={lang}
            saved={savedIds.has(loc.id)}
            onToggleSave={handleToggleSave}
            compact
            weekly={opts.weekly}
            showVideoDate={opts.videoDate}
          />
        </Reveal>
      ))}
    </DragScroll>
  )

  // 私藏、經典：網格先顯示 FOLD_LIMIT 個，按「再看 24 個」逐批展開；展開後標題旁和底部都有「收起」
  const [foldShown, setFoldShown] = useState<Record<string, number>>({})
  const foldSection = (id: string, title: string, sub: string, ids: string[]) => {
    if (ids.length === 0) return null
    const n = foldShown[id] ?? FOLD_LIMIT
    const items = pick(ids.slice(0, n))
    const waiting = items.length < Math.min(n, ids.length) // 完整清單還在載入
    const expanded = n > FOLD_LIMIT
    const collapse = () => {
      setFoldShown((f) => ({ ...f, [id]: FOLD_LIMIT }))
      document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }
    const more = () => { loadFull(); setFoldShown((f) => ({ ...f, [id]: n + FOLD_STEP })) }
    const btn = 'inline-flex items-center gap-1.5 text-[13px] font-bold text-ink bg-white border border-line rounded-full px-5 py-2.5 hover:border-ink/40 transition-colors'
    return (
      <section id={id} className={sectionCls}>
        {sectionHead(title, sub, expanded ? (
          <button onClick={collapse} className="shrink-0 text-[12px] font-bold text-brand hover:underline underline-offset-4">{zh ? '收起' : 'Show less'}</button>
        ) : null)}
        <div className="px-4 lg:px-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {items.map((loc, i) => (
            <Reveal key={loc.id} delay={i < FOLD_LIMIT ? (i % 6) * 50 : 0}>
              <LocationCard location={loc} lang={lang} saved={savedIds.has(loc.id)} onToggleSave={handleToggleSave} compact />
            </Reveal>
          ))}
        </div>
        {waiting && <p className="text-center text-[13px] text-muted mt-4">{fullError ? (zh ? '載入失敗' : 'Failed to load') : (zh ? '載入中…' : 'Loading…')}</p>}
        <div className="flex flex-wrap justify-center gap-2 mt-5 px-4">
          {n < ids.length && (
            <button onClick={more} className={btn}>
              {zh ? `再看 ${Math.min(FOLD_STEP, ids.length - n)} 個（還有 ${ids.length - n} 個）` : `Show ${Math.min(FOLD_STEP, ids.length - n)} more (${ids.length - n} left)`}
              <Icon name="chevron-down" size={14} />
            </button>
          )}
          {expanded && (
            <button onClick={collapse} className={btn}>
              {zh ? '收起' : 'Show less'} <Icon name="chevron-up" size={14} />
            </button>
          )}
        </div>
      </section>
    )
  }

  const moreLink = (href: string, label: string) => (
    <div className="px-4 lg:px-6 mt-3">
      <Link href={href} className="text-[13px] font-bold text-brand hover:text-brand-dark hover:underline underline-offset-4">{label} →</Link>
    </div>
  )
  const sectionCls = 'mt-9 pt-8 border-t border-line first:mt-0 first:border-t-0 first:pt-6 scroll-mt-14'

  return (
    <div className="max-w-md lg:max-w-6xl mx-auto bg-white min-h-screen overflow-hidden relative lg:border-x lg:border-line">

      {/* HERO：一句定位＋本週感。背景用本週精選第一名（沒有就用最新影片那間）的照片 */}
      <section className="relative overflow-hidden bg-ink">
        <Image
          src={home.heroPhoto ? photoUrl(home.heroPhoto, 1200) : '/hero-bangkok.jpg'}
          alt=""
          fill className="object-cover hero-drift"
          style={home.heroPhoto ? photoPosition(home.heroFocus, home.heroPhoto) : undefined}
          sizes="(max-width: 1152px) 100vw, 1152px"
          priority
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/30" />

        <div className="relative z-10 px-5 pt-20 pb-6 lg:px-12 lg:pt-28 lg:pb-12 lg:max-w-3xl lg:mx-auto lg:text-center">
          <h1 className="hero-rise hero-rise-1 font-liufen text-[32px] lg:text-[50px] text-white leading-[1.15] mb-2.5">
            {zh ? '找曼谷人自己會去的店' : 'Where Bangkok locals actually go'}
          </h1>
          <p className="hero-rise hero-rise-2 text-[15px] lg:text-[17px] text-white/90 leading-relaxed">
            {zh ? '住在曼谷的台灣人，每週更新曼谷人在瘋什麼。' : 'A Taiwanese local in Bangkok, updating every week.'}
          </p>
          {zh && <p className="hero-rise hero-rise-2 text-[13px] text-white/70 mt-0.5">Where Bangkok locals actually go.</p>}

          <div className="hero-rise hero-rise-3 mt-5 flex flex-col sm:flex-row gap-2.5 lg:justify-center">
            <a
              href={weeklyItems.length > 0 ? '#weekly' : '/theme/new'}
              className="w-full sm:w-auto text-center text-[15px] font-bold text-white bg-brand hover:bg-brand-dark rounded-lg px-6 py-3 transition-colors"
            >
              {zh ? '看本週話題' : "This week's picks"}
            </a>
            <a
              href="#areas"
              className="w-full sm:w-auto text-center text-[15px] font-bold text-white border border-white/60 hover:bg-white/10 rounded-lg px-6 py-3 transition-colors"
            >
              {zh ? '用區域找店' : 'Browse by area'}
            </a>
          </div>

          {/* 搜尋 */}
          <div ref={searchRef} className="hero-rise hero-rise-3 mt-3 flex items-center gap-2.5 bg-white rounded-lg px-4 py-2.5 lg:max-w-xl lg:mx-auto">
            <Icon name="search" size={16} className="text-muted shrink-0" />
            <input
              className="flex-1 text-[15px] text-left outline-none text-ink placeholder:text-muted bg-transparent"
              placeholder={strings[lang].searchPlaceholder as string}
              aria-label={zh ? '搜尋地點' : 'Search places'}
              onFocus={loadFull}
              value={query}
              onChange={(e) => {
                const v = e.target.value
                // 開始輸入時把搜尋框捲到畫面最上方（扣掉固定頂欄），結果才會出現在鍵盤上方看得到的地方
                if (!query && v && searchRef.current) {
                  window.scrollTo({ top: searchRef.current.getBoundingClientRect().top + window.scrollY - 56, behavior: 'smooth' })
                }
                setQuery(v)
              }}
              enterKeyHint="search"
            />
            {query && (
              <button onClick={() => setQuery('')} aria-label={zh ? '清除搜尋' : 'Clear search'} className="text-muted hover:text-ink transition-colors"><Icon name="x" size={16} /></button>
            )}
          </div>
        </div>
      </section>

      {/* MAP strip — collapsible */}
      <div className={`overflow-hidden transition-[height] duration-300 ease-in-out ${mapExpanded ? 'h-56 lg:h-96' : 'h-0'}`}>
        {mapEverOpened && (
          <LocationMap
            locations={filtered}
            lang={lang}
            userLocation={nearbyAnchor}
            nearbyMode={specialFilter === 'nearby'}
          />
        )}
      </div>

      {/* 內容區 */}
      <div className="relative bg-white">
        {/* 分類頁籤 + 地圖開關 */}
        <div ref={filterRef} className="flex items-stretch border-b border-line scroll-mt-2">
          <div className="flex-1 min-w-0">
            <CategoryTabs
              active={activeCategory}
              onChange={(cat) => { setActiveCategory(cat); setActiveTag('all') }}
              lang={lang}
              counts={categoryCounts}
            />
          </div>
          <button
            onClick={() => { setMapExpanded(v => !v); setMapEverOpened(true) }}
            aria-pressed={mapExpanded}
            className={`shrink-0 flex items-center gap-1.5 px-3.5 border-l border-line text-[13px] transition-colors ${mapExpanded ? 'text-brand font-bold' : 'text-muted hover:text-ink'}`}
          >
            <Icon name="map" size={16} />
            {lang === 'zh' ? (mapExpanded ? '收起' : '地圖') : (mapExpanded ? 'Hide' : 'Map')}
          </button>
        </div>

        {/* Filter row */}
        <div className={`bg-white border-b border-line py-2.5 relative ${showRoutes ? 'hidden' : ''}`}>
          <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-white to-transparent z-10" />
          <DragScroll className="flex gap-2 overflow-x-auto no-scrollbar px-3 lg:justify-center">
            {/* All */}
            <button
              onClick={() => { setSpecialFilter('all'); setActiveTag('all'); setActiveArea('all'); setLandmark(null); setGeoError(false) }}
              className={`text-[12px] px-3 py-1.5 rounded-full border whitespace-nowrap tap ${
                specialFilter === 'all' && activeTag === 'all' && activeArea === 'all'
                  ? 'bg-ink text-white border-ink'
                  : 'bg-white text-ink/70 border-line hover:border-ink/40'
              }`}
            >
              {lang === 'zh' ? '全部' : 'All'}
            </button>
            <div className="w-px bg-line mx-0.5 my-1.5" />
            {/* Nearby */}
            <button
              onClick={() => {
                if (specialFilter === 'nearby' && !landmark) { setSpecialFilter('all'); return }
                requestLocation()
              }}
              disabled={locating}
              className={`flex items-center gap-1 text-[12px] px-3 py-1.5 rounded-full border whitespace-nowrap tap ${
                specialFilter === 'nearby' && !landmark
                  ? 'bg-ink text-white border-ink'
                  : 'bg-white text-ink/70 border-line hover:border-ink/40'
              }`}
            >
              {locating
                ? <svg className="w-3 h-3 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>
                : <Icon name="locate" size={13} className="shrink-0" />
              }
              {lang === 'zh' ? '附近' : 'Near Me'}
            </button>
            {/* 現在營業中 */}
            <button
              onClick={() => setOpenNow((v) => !v)}
              aria-pressed={openNow}
              className={`flex items-center gap-1.5 text-[12px] px-3 py-1.5 rounded-full border whitespace-nowrap tap ${
                openNow ? 'bg-ink text-white border-ink' : 'bg-white text-ink/70 border-line hover:border-ink/40'
              }`}
            >
              <span className={`w-1.5 h-1.5 rounded-full ${openNow ? 'bg-emerald-400' : 'bg-emerald-600'}`} />
              {lang === 'zh' ? '營業中' : 'Open now'}
            </button>
            {/* Saved */}
            <button
              onClick={() => setSpecialFilter(specialFilter === 'saved' ? 'all' : 'saved')}
              className={`flex items-center gap-1 text-[12px] px-3 py-1.5 rounded-full border whitespace-nowrap tap ${
                specialFilter === 'saved'
                  ? 'bg-ink text-white border-ink'
                  : 'bg-white text-ink/70 border-line hover:border-ink/40'
              }`}
            >
              <Icon name="heart" size={12} fill={specialFilter === 'saved' ? 'currentColor' : 'none'} />
              {lang === 'zh' ? '我的收藏' : 'Saved'}
              {savedIds.size > 0 && <span className={`text-[9px] font-black ${specialFilter === 'saved' ? 'text-white/70' : 'text-muted'}`}>{savedIds.size}</span>}
            </button>
            {/* 區域：預設收起，點了才展開下面那一列 */}
            {areas.length > 0 && (
              <button
                onClick={() => setAreaOpen((v) => !v)}
                aria-expanded={areaOpen || activeArea !== 'all'}
                className={`lg:hidden flex items-center gap-1 text-[12px] px-3 py-1.5 rounded-full border whitespace-nowrap tap ${
                  activeArea !== 'all' ? 'bg-ink text-white border-ink' : 'bg-white text-ink/70 border-line hover:border-ink/40'
                }`}
              >
                {activeArea !== 'all' ? activeArea : (lang === 'zh' ? '區域' : 'Area')}
                <Icon name="chevron-down" size={12} className={`transition-transform ${areaOpen || activeArea !== 'all' ? 'rotate-180' : ''}`} />
              </button>
            )}
            <div className="w-px bg-line mx-0.5 my-1.5" />
            {/* Tag filters */}
            {activeCategory !== 'temple' && TAG_ORDER.map((tag) => {
              const m = TAG_META[tag]
              const TagIcon = TAG_ICON[tag]
              return (
                <button
                  key={tag}
                  onClick={() => { setActiveTag(activeTag === tag ? 'all' : tag); setSpecialFilter('all') }}
                  className={`inline-flex items-center gap-1 text-[12px] px-3 py-1.5 rounded-full border whitespace-nowrap tap ${
                    activeTag === tag
                      ? 'bg-ink text-white border-ink'
                      : 'bg-white text-ink/70 border-line hover:border-ink/40'
                  }`}
                >
                  <TagIcon size={13} className="shrink-0" /> {lang === 'zh' ? m.zh : m.en}
                </button>
              )
            })}
          </DragScroll>
        </div>

        {/* Area chips（手機預設收起，桌機常駐） */}
        {areas.length > 0 && !showRoutes && (
          <div className={`bg-white border-b border-line py-2.5 relative ${areaOpen || activeArea !== 'all' ? '' : 'hidden lg:block'}`}>
            <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-white to-transparent z-10 lg:hidden" />
            <DragScroll className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-3 lg:flex-wrap lg:justify-center lg:gap-y-2">
              <Icon name="map-pin" size={14} className="text-gray-400 shrink-0" />
              <button
                onClick={() => { setActiveArea('all'); setSpecialFilter('all'); setLandmark(null) }}
                className={`text-[12px] px-3 py-1.5 rounded-full border whitespace-nowrap tap ${
                  activeArea === 'all' ? 'bg-ink text-white border-ink' : 'bg-white text-ink/70 border-line hover:border-ink/40'
                }`}
              >
                {lang === 'zh' ? '所有區域' : 'All Areas'}
              </button>
              {(showAllAreas ? areas : areas.filter((a, i) => i < AREA_LIMIT || a === activeArea)).map((a) => (
                <button
                  key={a}
                  onClick={() => { setActiveArea(activeArea === a ? 'all' : a); setSpecialFilter('all'); setLandmark(null) }}
                  className={`text-[12px] px-3 py-1.5 rounded-full border whitespace-nowrap tap ${
                    activeArea === a ? 'bg-ink text-white border-ink' : 'bg-white text-ink/70 border-line hover:border-ink/40'
                  }`}
                >
                  {a}
                </button>
              ))}
              {areas.length > AREA_LIMIT && (
                <button
                  onClick={() => setShowAllAreas((v) => !v)}
                  aria-expanded={showAllAreas}
                  className="text-[12px] px-3 py-1.5 rounded-full whitespace-nowrap tap text-brand font-bold hover:underline underline-offset-4"
                >
                  {showAllAreas ? (lang === 'zh' ? '收起' : 'Less') : (lang === 'zh' ? `更多區域（${areas.length - AREA_LIMIT}）` : `More (${areas.length - AREA_LIMIT})`)}
                </button>
              )}
            </DragScroll>
          </div>
        )}

        {/* 地標列：按了「附近」或定位失敗時出現，選一個地標就以它為中心找 5 公里內的店 */}
        {(specialFilter === 'nearby' || geoError) && (
          <div className="bg-white border-b border-line py-2.5 relative">
            {geoError && (
              <p className="px-3 pb-1.5 text-[12px] font-bold text-rose-600">
                {lang === 'zh' ? '拿不到你的定位，可以改選一個地標：' : "Couldn't get your location. Pick a landmark instead:"}
              </p>
            )}
            <div className="pointer-events-none absolute right-0 top-0 bottom-0 w-8 bg-gradient-to-l from-white to-transparent z-10" />
            <DragScroll className="flex items-center gap-1.5 overflow-x-auto no-scrollbar px-3">
              <span className="shrink-0 text-[11px] font-bold text-gray-400 whitespace-nowrap">
                {lang === 'zh' ? '或選地標' : 'Or near'}
              </span>
              {LANDMARKS.map((lm) => (
                <button
                  key={lm.id}
                  onClick={() => pickLandmark(lm)}
                  className={`inline-flex items-center gap-1 text-[12px] px-3 py-1.5 rounded-full border whitespace-nowrap tap ${
                    landmark?.id === lm.id ? 'bg-ink text-white border-ink' : 'bg-white text-ink/70 border-line hover:border-ink/40'
                  }`}
                >
                  <MIcon name={lm.icon} size={13} className="shrink-0" /> {lang === 'zh' ? lm.zh : lm.en}
                </button>
              ))}
            </DragScroll>
          </div>
        )}

        {/* 切換分類時整塊內容重新淡入 */}
        <div ref={tabFadeRef}>
        {/* 編輯台（預設，沒有篩選時）。同一地點只出現一次，名單由 lib/home.ts 在伺服器算好 */}
        {showSections && (
          <div className="pb-4">
            {/* 1. 本週曼谷人在瘋什麼：後台勾本週＋寫入選理由才會進來，最多 6 個 */}
            {weeklyItems.length > 0 && (
              <section id="weekly" className={sectionCls}>
                {sectionHead(
                  zh ? '本週曼谷人在瘋什麼' : 'What Bangkok is into this week',
                  undefined,
                  home.stats.updated ? <span className="shrink-0 text-[12px] text-muted">{zh ? `更新於 ${home.stats.updated}` : `Updated ${home.stats.updated}`}</span> : null,
                )}
                {cardRow(weeklyItems, { weekly: true, cols: 6 })}
                {moreLink('/theme/new', zh ? '看全部話題' : 'All trending spots')}
              </section>
            )}

            {/* 2. 曼谷人拍過：只放有影片的店，寧可少、不混入沒拍過的 */}
            {filmedItems.length > 0 && (
              <section id="filmed" className={sectionCls}>
                {sectionHead(zh ? '曼谷人拍過' : 'We filmed these', zh ? '親自去拍了影片的店，點進去看影片和怎麼去' : 'Places we visited and filmed ourselves')}
                {cardRow(filmedItems, { videoDate: true, cols: 6 })}
                {moreLink('/ig', zh ? '看全部影片' : 'All our videos')}
              </section>
            )}

            {/* 3. 一日路線 */}
            {home.routes.length > 0 && (
              <section id="routes" className={sectionCls}>
                {sectionHead(zh ? '一日路線' : 'Day routes', zh ? '照順序走，不用自己排' : 'Follow the stops in order')}
                <div className="px-4 lg:px-6 grid gap-3 lg:grid-cols-3">
                  {home.routes.map((r) => (
                    <Link key={r.slug} href={`/guide/${r.slug}`} className="group flex lg:flex-col rounded-lg border border-line overflow-hidden bg-white hover:border-ink/30 card-press">
                      <div className="relative w-28 lg:w-full shrink-0 lg:aspect-[16/9] bg-paper">
                        <Image src={r.covers[0] ? photoUrl(r.covers[0], 480) : FALLBACK_PHOTO} alt="" fill className="object-cover" sizes="(max-width: 1024px) 112px, 360px" />
                      </div>
                      <div className="p-3 min-w-0">
                        <h3 className="text-[15px] font-bold text-ink leading-snug group-hover:text-brand transition-colors">{zh ? r.title_zh : r.title_en}</h3>
                        <p className="text-[12px] text-muted mt-1.5">
                          {[zh ? `${r.stops} 站` : `${r.stops} stops`, zh ? r.time_zh : r.time_en, r.station].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                    </Link>
                  ))}
                </div>
                {moreLink('/guide', zh ? '看全部路線' : 'All routes')}
              </section>
            )}

            {/* 4. 用區域找：只列 5 個地點以上的街區 */}
            {home.areas.length > 0 && (
              <section id="areas" className={sectionCls}>
                {sectionHead(zh ? '用區域找' : 'Browse by area', zh ? '住哪、逛哪，就從那一區開始' : 'Start from where you are')}
                <ul className="px-4 lg:px-6 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                  {home.areas.map((a) => (
                    <li key={a.slug}>
                      <Link href={`/area/${a.slug}`} className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2.5 hover:border-ink/30 transition-colors">
                        <span className="text-[14px] font-bold text-ink truncate">{a.area}</span>
                        <span className="shrink-0 text-[12px] text-muted">{a.count}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* 5. 在地私藏、經典必訪：先列 12 個（拍過、去過排前面），其餘按「查看全部」展開 */}
            {foldSection('hidden-gems', zh ? '在地私藏' : 'Hidden gems', zh ? '在地人才知道的地方' : "Locals' best-kept secrets", home.gems)}
            {foldSection('classics', zh ? '經典必訪' : 'Must visit', zh ? '經典不敗，值得回訪' : 'Timeless picks, always worth it', home.classics)}

            {/* 曼谷日記：有文章才顯示 */}
            {diary.length > 0 && (
              <section className={sectionCls}>
                {sectionHead(zh ? '曼谷日記' : 'Bangkok Diary', zh ? '住在曼谷的日常' : 'Everyday life in Bangkok',
                  <Link href="/diary" className="shrink-0 text-[12px] text-brand hover:text-brand-dark hover:underline underline-offset-4 whitespace-nowrap">{zh ? '看全部' : 'See all'} →</Link>)}
                <DragScroll className="flex gap-3 overflow-x-auto no-scrollbar px-4 lg:px-6 pb-1 lg:cursor-grab">
                  {diary.map((e) => (
                    <Link key={e.id} href={`/diary#${e.id}`} className="shrink-0 w-60 lg:w-72 group">
                      <div className="relative aspect-[4/3] rounded-lg overflow-hidden bg-paper mb-2">
                        <Image src={e.photo} alt={e.place ?? ''} fill className="object-cover group-hover:scale-[1.02] transition-transform" sizes="(max-width: 1024px) 240px, 288px" />
                      </div>
                      <p className="text-[11px] font-bold text-muted mb-0.5">{e.date.replaceAll('-', '.')}{e.place ? ` · ${e.place}` : ''}</p>
                      <p className="text-[14px] text-ink leading-snug line-clamp-2">{e.text}</p>
                    </Link>
                  ))}
                </DragScroll>
              </section>
            )}

            {tripEnabled && (
              <div className="mt-8 px-4 lg:max-w-2xl lg:mx-auto">
                <TripCta lang={lang} />
              </div>
            )}

            {/* 6. 關於＋聯絡我們（頁尾上方） */}
            <section id="about" className={`${sectionCls} px-4 lg:px-6 pb-6`}>
              <div className="grid gap-9 lg:grid-cols-2 lg:gap-16">
                <div>
                  <h2 className="font-liufen text-[21px] lg:text-[26px] text-ink leading-tight mb-1.5 lg:mb-3">{zh ? '關於曼谷人' : 'About BKK LOCAL'}</h2>
                  <p className="text-[14px] lg:text-[15px] text-ink/85 leading-[1.85]">
                    {zh ? '我是住在曼谷的台灣人。' : "I'm a Taiwanese living in Bangkok. "}
                    <br className="lg:hidden" />
                    {zh ? '影片不出鏡，用中文旁白帶你看店。' : 'I narrate my videos in Mandarin and stay off camera.'}
                    <br />
                    {zh ? '每週更新曼谷人正在去的地方。' : 'New places every week.'}
                  </p>
                  <a href={INSTAGRAM_URL} target="_blank" rel="noopener" className="inline-flex items-center gap-2 mt-5 min-h-[44px] text-[14px] font-bold text-white bg-ink hover:bg-ink/85 rounded-full px-5 transition-colors">
                    <Icon name="instagram" size={16} /> {zh ? '追蹤' : 'Follow'} @{INSTAGRAM_HANDLE}
                  </a>
                </div>
                <div>
                  <h2 className="font-liufen text-[21px] lg:text-[26px] text-ink leading-tight mb-1.5 lg:mb-3">{zh ? '聯絡我們' : 'Contact'}</h2>
                  <p className="text-[14px] lg:text-[15px] text-ink/85 leading-[1.85]">
                    {zh ? '有任何問題或想法，都歡迎找我們。' : 'Questions or ideas? Get in touch.'}
                  </p>
                  <div className="mt-3 border-t border-line">
                    {[
                      { label: 'Email', value: COLLAB_EMAIL, href: `mailto:${COLLAB_EMAIL}`, external: false },
                      { label: zh ? 'IG 私訊' : 'Instagram DM', value: `@${INSTAGRAM_HANDLE}`, href: CONTACT_URL, external: true },
                    ].map((c) => (
                      <a key={c.href} href={c.href} {...(c.external ? { target: '_blank', rel: 'noopener' } : {})} className="group flex items-center gap-3 min-h-[52px] py-2 border-b border-line">
                        <span className="w-[88px] shrink-0 text-[13px] text-muted">{c.label}</span>
                        <span className="min-w-0 flex-1 text-[15px] font-bold text-ink break-all group-hover:text-brand transition-colors">{c.value}</span>
                        <span aria-hidden className="text-brand transition-transform group-hover:translate-x-0.5">→</span>
                      </a>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          </div>
        )}

        {showRoutes && !fullLoading && (
          <section className="px-4 pt-4 pb-10 lg:max-w-5xl lg:mx-auto">
            <RouteList lang={lang} locations={locations} />
          </section>
        )}

        {/* Filtered / search view */}
        {!showSections && fullLoading && (
          <div className="py-20 text-center text-[13px] text-muted" aria-live="polite">
            {fullError
              ? <button onClick={loadFull} className="font-bold text-brand underline underline-offset-4">{zh ? '載入失敗，點這裡重試' : 'Failed to load. Tap to retry'}</button>
              : (zh ? '載入中…' : 'Loading…')}
          </div>
        )}

        {!showSections && !showRoutes && !fullLoading && (
          <section className="px-4 pt-4 pb-10">
            {filtered.length > 0 ? (
              <>
                {specialFilter === 'saved' && <ShareListBar ids={filtered.map((l) => l.id)} lang={lang} />}
                <div className="flex items-center justify-between mb-3">
                  <p className="text-[13px] text-muted" aria-live="polite">
                    {lang === 'zh' ? `找到 ${filtered.length} 家` : `${filtered.length} places`}
                  </p>
                  <label className="flex items-center gap-1.5 text-[13px] text-muted">
                    <span className="sr-only">{lang === 'zh' ? '排序' : 'Sort'}</span>
                    <select
                      value={sortBy === 'distance' && !nearbyAnchor ? 'default' : sortBy}
                      onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
                      className="bg-white border border-line rounded-lg px-2 py-1.5 text-[13px] text-ink outline-none focus:border-ink/40"
                    >
                      <option value="default">{lang === 'zh' ? '預設排序' : 'Default'}</option>
                      {nearbyAnchor && <option value="distance">{lang === 'zh' ? '距離近到遠' : 'Nearest'}</option>}
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
                  {gridItems.slice(0, gridLimit).map((loc, i) => (
                    <Reveal key={loc.id} delay={(i % 5) * 60}>
                      <LocationCard
                        location={loc}
                        lang={lang}
                        distanceKm={nearbyAnchor ? haversineKm(nearbyAnchor.lat, nearbyAnchor.lng, loc.lat, loc.lng) : undefined}
                        saved={savedIds.has(loc.id)}
                        onToggleSave={handleToggleSave}
                        compact
                        hideTag={activeTag !== 'all'}
                        videoCover={specialFilter === 'featured'}
                      />
                    </Reveal>
                  ))}
                </div>
                {filtered.length > gridLimit && (
                  <div className="flex justify-center mt-6">
                    <button
                      onClick={() => setGridLimit((n) => n + GRID_PAGE)}
                      className="flex items-center gap-1.5 text-[13px] font-bold text-ink bg-white border border-line rounded-full px-6 py-2.5 hover:border-ink/40 transition-colors"
                    >
                      {lang === 'zh' ? '載入更多' : 'Load more'}
                      <span className="text-[11px] text-gray-400 font-semibold">
                        {Math.min(gridLimit, filtered.length)} / {filtered.length}
                      </span>
                    </button>
                  </div>
                )}
              </>
            ) : specialFilter === 'saved' ? (
              <div className="flex flex-col items-center justify-center py-20 text-gray-400 px-8">
                <Icon name="heart" size={48} className="mb-4 text-gray-300" />
                <p className="text-sm font-bold text-gray-400 mb-1">{lang === 'zh' ? '還沒有收藏任何地點' : 'No saved places yet'}</p>
                <p className="text-xs text-gray-300 text-center">{lang === 'zh' ? '點擊卡片上的 ♡ 加入收藏清單' : 'Tap ♡ on any card to save it here'}</p>
              </div>
            ) : specialFilter === 'nearby' ? (
              <div className="flex flex-col items-center justify-center py-20 text-gray-400 px-8">
                <span className="mb-4 text-gray-200"><MIcon name="near_me" size={48} /></span>
                <p className="text-sm font-bold text-gray-400 mb-1">
                  {!nearbyAnchor
                    ? (lang === 'zh' ? '選一個地標看看附近有什麼' : 'Pick a landmark to see what is nearby')
                    : (lang === 'zh' ? '5 公里內沒有符合的地點' : 'Nothing matches within 5 km')}
                </p>
                {nearbyAnchor && (
                  <p className="text-xs text-gray-300 text-center">
                    {lang === 'zh' ? '換個地標，或清掉分類篩選試試' : 'Try another landmark or clear the category filter'}
                  </p>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center py-20 text-gray-400">
                <Icon name="search" size={48} className="mb-4 text-gray-300" />
                <p className="text-sm">{strings[lang].emptyState as string}</p>
              </div>
            )}
          </section>
        )}
        </div>

        <SiteFooter lang={lang} />
      </div>
    </div>
  )
}
