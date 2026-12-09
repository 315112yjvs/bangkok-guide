'use client'
import Link from 'next/link'
import Image from 'next/image'
import { useEffect, useMemo, useState } from 'react'
import { useLanguage } from '@/hooks/useLanguage'
import { LanguageToggle } from '@/components/LanguageToggle'
import { Icon } from '@/components/icons/Icon'
import { photoUrl, FALLBACK_PHOTO } from '@/lib/photo'
import { directionsUrl, MAX_DIR_STOPS } from '@/lib/mapsDir'
import { LIST_ID_LEN } from '@/lib/shareList'
import {
  type Plan, emptyPlan, encodePlan, decodePlan, loadPlan, savePlan, planStopCount, MAX_DAYS, MAX_STOPS_PER_DAY,
} from '@/lib/plan'

export type PlanPlace = {
  id: string
  slug: string
  name_zh: string
  name_en: string
  photo: string
  category: string
  area: string
  lat: number
  lng: number
  placeId: string | null
}

const SAVED_KEY = 'saved_locations'

function readSaved(): string[] {
  try { return JSON.parse(localStorage.getItem(SAVED_KEY) ?? '[]') as string[] } catch { return [] }
}

// 排行程：
// - 沒帶 ?d= 是「我的行程」，從收藏挑店排進每一天，存在這台裝置的瀏覽器
// - 帶 ?d= 是朋友分享來的行程，只能看，可以一鍵存成自己的再改
export function PlanView({ places }: { places: PlanPlace[] }) {
  const { lang, setLang } = useLanguage()
  const zh = lang === 'zh'
  const byId = useMemo(() => new Map(places.map((p) => [p.id, p])), [places])
  const byPrefix = useMemo(() => new Map(places.map((p) => [p.id.slice(0, LIST_ID_LEN), p])), [places])

  const [ready, setReady] = useState(false)
  const [shared, setShared] = useState<string[][] | null>(null)   // 分享來的行程（完整 id）
  const [plan, setPlan] = useState<Plan>(emptyPlan)
  const [saved, setSaved] = useState<string[]>([])
  const [activeDay, setActiveDay] = useState(0)
  const [confirmReplace, setConfirmReplace] = useState(false)

  useEffect(() => {
    const d = new URLSearchParams(window.location.search).get('d')
    if (d) {
      const days = decodePlan(d).map((day) => day.map((pre) => byPrefix.get(pre)?.id).filter((id): id is string => !!id))
      setShared(days.length > 0 ? days : [[]])
    }
    setPlan(loadPlan())
    setSaved(readSaved())
    setReady(true)
  }, [byPrefix])

  // 我的行程有變就存起來（只存網站上還找得到的店）
  function update(next: Plan) {
    setPlan(next)
    savePlan(next)
  }

  const days = plan.days.map((d) => d.filter((id) => byId.has(id)))
  const inPlan = new Set(days.flat())
  const pool = saved.filter((id) => byId.has(id) && !inPlan.has(id))
  const day = Math.min(activeDay, days.length - 1)

  const addStop = (id: string) => {
    if (days[day].length >= MAX_STOPS_PER_DAY) return
    update({ days: days.map((d, i) => (i === day ? [...d, id] : d)) })
  }
  const removeStop = (di: number, si: number) => update({ days: days.map((d, i) => (i === di ? d.filter((_, j) => j !== si) : d)) })
  const moveStop = (di: number, si: number, delta: number) => {
    const list = [...days[di]]
    const sj = si + delta
    if (sj < 0 || sj >= list.length) return
    ;[list[si], list[sj]] = [list[sj], list[si]]
    update({ days: days.map((d, i) => (i === di ? list : d)) })
  }
  const moveToDay = (di: number, si: number, target: number) => {
    if (target === di || days[target].length >= MAX_STOPS_PER_DAY) return
    const id = days[di][si]
    update({ days: days.map((d, i) => (i === di ? d.filter((_, j) => j !== si) : i === target ? [...d, id] : d)) })
  }
  const addDay = () => {
    if (days.length >= MAX_DAYS) return
    update({ days: [...days, []] })
    setActiveDay(days.length)
  }
  const removeDay = (di: number) => {
    if (days.length <= 1) return
    update({ days: days.filter((_, i) => i !== di) })
    setActiveDay(Math.max(0, Math.min(day, days.length - 2)))
  }

  // 分享來的行程存成自己的：取代目前行程，並把店都加進收藏
  function adoptShared() {
    if (!shared) return
    if (planStopCount({ days }) > 0 && !confirmReplace) { setConfirmReplace(true); return }
    update({ days: shared.length > 0 ? shared : [[]] })
    const mine = readSaved()
    const merged = Array.from(new Set([...mine, ...shared.flat()]))
    localStorage.setItem(SAVED_KEY, JSON.stringify(merged))
    setSaved(merged)
    setShared(null)
    setActiveDay(0)
    setConfirmReplace(false)
    window.history.replaceState(null, '', '/plan')
  }

  const header = (
    <div className="border-b border-line px-4 pt-5 pb-6 lg:px-10 lg:pt-8 lg:pb-8">
      <div className="flex items-center justify-between mb-5">
        <Link href="/" className="flex items-center gap-1.5 text-muted hover:text-ink text-sm transition-colors">
          <Icon name="arrow-left" size={16} />
          {zh ? '曼谷人' : 'BKK LOCAL'}
        </Link>
        <LanguageToggle lang={lang} setLang={setLang} tone="light" />
      </div>
      <p className="flex items-center gap-1.5 text-[12px] font-bold text-brand tracking-[0.08em] mb-2">
        <Icon name="route" size={15} /> {zh ? '我的行程' : 'MY TRIP'}
      </p>
      <h1 className="font-liufen text-[28px] lg:text-[36px] text-ink leading-tight mb-2">
        {shared ? (zh ? '朋友分享的曼谷行程' : 'A Bangkok trip from your friend') : (zh ? '排我的曼谷行程' : 'Plan my Bangkok trip')}
      </h1>
      <p className="text-[14px] text-ink/75 leading-[1.7]">
        {shared
          ? (zh ? '每天的店都排好了，點「用 Google Maps 開啟」就能照順序走。想改成自己的版本，按下面的按鈕存起來。' : 'Each day is already in order. Open it in Google Maps to follow the route, or save it as your own and change it.')
          : (zh ? '從收藏的店挑，排進每一天。排好後把連結傳給旅伴，對方點開就看到同一份行程。' : 'Pick from your saved places and arrange them by day. Share the link and your friends see the same trip.')}
      </p>
    </div>
  )

  if (!ready) {
    return <div className="max-w-md lg:max-w-3xl mx-auto bg-white min-h-screen lg:border-x lg:border-line">{header}</div>
  }

  // ── 朋友分享來的行程 ──
  if (shared) {
    const total = shared.flat().length
    return (
      <div className="max-w-md lg:max-w-3xl mx-auto bg-white min-h-screen lg:border-x lg:border-line">
        {header}
        <div className="px-4 lg:px-10 py-6 space-y-8">
          {total === 0 && <p className="text-[14px] text-muted">{zh ? '這個連結裡的店找不到了，可能已經下架。' : 'The places in this link are no longer listed.'}</p>}
          {shared.map((d, di) => d.length > 0 && (
            <DaySection key={di} index={di} ids={d} byId={byId} zh={zh} />
          ))}
          {total > 0 && (
            <div className="rounded-lg border border-line bg-paper p-4">
              <button onClick={adoptShared} className="w-full py-3 bg-ink text-white font-bold text-[14px] rounded-lg hover:bg-ink/85 tap">
                {confirmReplace
                  ? (zh ? '確定取代我原本的行程' : 'Replace my current trip')
                  : (zh ? '存成我的行程，自己再改' : 'Save as my trip and edit')}
              </button>
              <p className="text-[12px] text-muted mt-2 text-center">
                {confirmReplace
                  ? (zh ? '你在這台裝置已經排過行程，存下來會取代原本的。' : 'You already have a trip on this device. Saving will replace it.')
                  : (zh ? '店家也會一起加進你的收藏。' : 'The places are added to your saved list too.')}
              </p>
            </div>
          )}
        </div>
      </div>
    )
  }

  // ── 我的行程 ──
  const total = days.flat().length
  const shareUrl = `https://www.bkk-local.com/plan?d=${encodePlan({ days })}`

  return (
    <div className="max-w-md lg:max-w-3xl mx-auto bg-white min-h-screen lg:border-x lg:border-line">
      {header}

      <div className="px-4 lg:px-10 py-6">
        {/* 分天頁籤 */}
        <div className="flex gap-2 overflow-x-auto no-scrollbar mb-4">
          {days.map((d, di) => (
            <button
              key={di}
              onClick={() => setActiveDay(di)}
              className={`shrink-0 text-[13px] px-3.5 py-1.5 rounded-full border whitespace-nowrap tap ${
                di === day ? 'bg-ink text-white border-ink' : 'bg-white text-ink/70 border-line hover:border-ink/40'
              }`}
            >
              {zh ? `第 ${di + 1} 天` : `Day ${di + 1}`}
              {d.length > 0 && <span className={`ml-1 text-[11px] ${di === day ? 'text-white/70' : 'text-muted'}`}>{d.length}</span>}
            </button>
          ))}
          {days.length < MAX_DAYS && (
            <button onClick={addDay} className="shrink-0 inline-flex items-center gap-1 text-[13px] px-3.5 py-1.5 rounded-full border border-dashed border-line text-muted hover:text-ink hover:border-ink/40 tap">
              <Icon name="plus" size={13} /> {zh ? '加一天' : 'Add day'}
            </button>
          )}
        </div>

        {/* 這一天的店 */}
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-[16px] font-bold text-ink">{zh ? `第 ${day + 1} 天` : `Day ${day + 1}`}</h2>
          {days.length > 1 && (
            <button onClick={() => removeDay(day)} className="inline-flex items-center gap-1 text-[12px] text-muted hover:text-red-600">
              <Icon name="trash-2" size={13} /> {zh ? '刪除這天' : 'Delete day'}
            </button>
          )}
        </div>
        {days[day].length === 0 ? (
          <p className="text-[13px] text-muted rounded-lg border border-dashed border-line px-4 py-6 text-center">
            {zh ? '這天還沒有店，從下面的收藏點「加入」。' : 'No places yet. Add some from your saved list below.'}
          </p>
        ) : (
          <ol className="space-y-2">
            {days[day].map((id, si) => {
              const p = byId.get(id)!
              return (
                <li key={id} className="flex items-center gap-3 rounded-lg border border-line p-2">
                  <span className="shrink-0 w-6 h-6 rounded-full bg-brand text-white text-[12px] font-bold flex items-center justify-center">{si + 1}</span>
                  <Thumb p={p} />
                  <Link href={`/location/${p.slug}`} className="flex-1 min-w-0">
                    <p className="text-[14px] font-bold text-ink leading-snug line-clamp-2 break-words">{zh ? p.name_zh : p.name_en}</p>
                    <p className="text-[12px] text-muted truncate">{p.area}</p>
                  </Link>
                  <div className="shrink-0 flex items-center">
                    <IconBtn label={zh ? '上移' : 'Move up'} disabled={si === 0} onClick={() => moveStop(day, si, -1)} icon="chevron-up" />
                    <IconBtn label={zh ? '下移' : 'Move down'} disabled={si === days[day].length - 1} onClick={() => moveStop(day, si, 1)} icon="chevron-down" />
                    {days.length > 1 && (
                      <select
                        aria-label={zh ? '移到其他天' : 'Move to another day'}
                        value=""
                        onChange={(e) => e.target.value !== '' && moveToDay(day, si, Number(e.target.value))}
                        className="w-[52px] text-[11px] text-muted bg-transparent border border-line rounded-sm px-1 py-1 mx-0.5"
                      >
                        <option value="">{zh ? '移到' : 'Move'}</option>
                        {days.map((_, ti) => ti !== day && <option key={ti} value={ti}>{zh ? `第 ${ti + 1} 天` : `Day ${ti + 1}`}</option>)}
                      </select>
                    )}
                    <IconBtn label={zh ? '移除' : 'Remove'} onClick={() => removeStop(day, si)} icon="x" />
                  </div>
                </li>
              )
            })}
          </ol>
        )}
        {days[day].length > 0 && <MapsButton ids={days[day]} byId={byId} zh={zh} className="mt-3" />}

        {/* 收藏的店 */}
        <h2 className="text-[12px] font-bold text-muted tracking-[0.08em] mt-8 mb-2.5">
          {zh ? `從收藏加到第 ${day + 1} 天` : `Add to day ${day + 1} from saved`}
        </h2>
        {pool.length === 0 ? (
          <p className="text-[13px] text-muted leading-relaxed">
            {saved.length === 0
              ? (zh ? '還沒有收藏的店。回首頁在喜歡的店按愛心，就會出現在這裡。' : 'Nothing saved yet. Tap the heart on places you like and they show up here.')
              : (zh ? '收藏的店都排進行程了。' : 'All your saved places are in the trip.')}{' '}
            <Link href="/" className="text-brand font-bold hover:underline underline-offset-4">{zh ? '去找店' : 'Find places'}</Link>
          </p>
        ) : (
          <ul className="space-y-2">
            {pool.map((id) => {
              const p = byId.get(id)!
              const full = days[day].length >= MAX_STOPS_PER_DAY
              return (
                <li key={id} className="flex items-center gap-3 rounded-lg border border-line p-2">
                  <Thumb p={p} />
                  <Link href={`/location/${p.slug}`} className="flex-1 min-w-0">
                    <p className="text-[14px] font-bold text-ink leading-snug line-clamp-2 break-words">{zh ? p.name_zh : p.name_en}</p>
                    <p className="text-[12px] text-muted truncate">{p.area}</p>
                  </Link>
                  <button
                    onClick={() => addStop(id)}
                    disabled={full}
                    className="shrink-0 inline-flex items-center gap-1 text-[12px] font-bold text-brand border border-brand/40 hover:bg-brand hover:text-white disabled:opacity-40 rounded-full px-3 py-1.5 tap"
                  >
                    <Icon name="plus" size={12} /> {zh ? '加入' : 'Add'}
                  </button>
                </li>
              )
            })}
          </ul>
        )}

        {/* 分享 */}
        {total > 0 && <ShareBar url={shareUrl} total={total} dayCount={days.filter((d) => d.length > 0).length} zh={zh} />}
      </div>
    </div>
  )
}

function Thumb({ p }: { p: PlanPlace }) {
  return (
    <div className="relative shrink-0 w-12 h-12 rounded-lg overflow-hidden bg-paper">
      <Image src={p.photo ? photoUrl(p.photo, 480) : FALLBACK_PHOTO} alt="" fill className="object-cover" sizes="48px" />
    </div>
  )
}

function IconBtn({ label, icon, onClick, disabled }: { label: string; icon: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button aria-label={label} title={label} onClick={onClick} disabled={disabled} className="p-1.5 text-muted hover:text-ink disabled:opacity-25">
      <Icon name={icon} size={16} />
    </button>
  )
}

function MapsButton({ ids, byId, zh, className = '' }: { ids: string[]; byId: Map<string, PlanPlace>; zh: boolean; className?: string }) {
  const stops = ids.map((id) => byId.get(id)!).map((p) => ({ name: p.name_en, lat: p.lat, lng: p.lng, placeId: p.placeId }))
  const over = stops.length > MAX_DIR_STOPS
  return (
    <div className={className}>
      <a
        href={directionsUrl(stops)}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center justify-center gap-2 w-full py-3 bg-brand text-white font-bold text-[14px] rounded-lg hover:bg-brand-dark tap"
      >
        <Icon name="map" size={16} />
        {stops.length === 1 ? (zh ? '用 Google Maps 開啟' : 'Open in Google Maps') : (zh ? '用 Google Maps 開啟這天的路線' : 'Open this day in Google Maps')}
      </a>
      {over && (
        <p className="text-[12px] text-muted mt-1.5">
          {zh ? `Google Maps 一條路線最多 ${MAX_DIR_STOPS} 站，只會帶前 ${MAX_DIR_STOPS} 站，可以把後面的移到另一天。` : `Google Maps takes up to ${MAX_DIR_STOPS} stops per route, so only the first ${MAX_DIR_STOPS} are included.`}
        </p>
      )}
    </div>
  )
}

// 分享來的行程：每天一段，只能看
function DaySection({ index, ids, byId, zh }: { index: number; ids: string[]; byId: Map<string, PlanPlace>; zh: boolean }) {
  return (
    <section>
      <h2 className="text-[16px] font-bold text-ink mb-3">{zh ? `第 ${index + 1} 天` : `Day ${index + 1}`}</h2>
      <ol>
        {ids.map((id, si) => {
          const p = byId.get(id)!
          return (
            <li key={id} className="relative flex gap-3 pb-4 last:pb-0">
              {si < ids.length - 1 && <span className="absolute left-[11px] top-7 bottom-0 w-px bg-line" />}
              <span className="relative shrink-0 w-6 h-6 rounded-full bg-brand text-white text-[12px] font-bold flex items-center justify-center">{si + 1}</span>
              <Link href={`/location/${p.slug}`} className="group flex-1 min-w-0 flex items-center gap-3">
                <Thumb p={p} />
                <div className="min-w-0">
                  <p className="text-[15px] font-bold text-ink group-hover:text-brand truncate">{zh ? p.name_zh : p.name_en}</p>
                  <p className="text-[12px] text-muted truncate">{p.area}</p>
                </div>
              </Link>
            </li>
          )
        })}
      </ol>
      <MapsButton ids={ids} byId={byId} zh={zh} className="mt-3" />
    </section>
  )
}

function ShareBar({ url, total, dayCount, zh }: { url: string; total: number; dayCount: number; zh: boolean }) {
  const [copied, setCopied] = useState(false)
  const text = zh ? `我的曼谷行程（${dayCount} 天 ${total} 站）` : `My Bangkok trip (${dayCount} days, ${total} stops)`

  async function share() {
    // 手機上叫出系統分享（LINE、Messenger 都在裡面）；電腦或不支援就複製連結
    if (navigator.share) {
      try { await navigator.share({ title: text, url }) } catch { /* 使用者取消 */ }
      return
    }
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch { window.prompt(zh ? '複製這個連結' : 'Copy this link', url) }
  }

  return (
    <div className="flex items-center gap-2 mt-8 p-3 rounded-lg bg-paper border border-line">
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-bold text-ink">{zh ? '分享行程給旅伴' : 'Share the trip'}</p>
        <p className="text-[11px] text-muted">{zh ? '對方點開就看到排好的每一天' : 'They open the link and see every day in order'}</p>
      </div>
      <a
        href={`https://social-plugins.line.me/lineit/share?url=${encodeURIComponent(url)}`}
        target="_blank"
        rel="noopener"
        className="shrink-0 text-[12px] font-bold text-white bg-[#06C755] hover:opacity-90 rounded-lg px-3 py-2"
      >
        LINE
      </a>
      <button onClick={share} className="shrink-0 inline-flex items-center gap-1 text-[12px] font-bold text-white bg-ink hover:bg-ink/85 rounded-lg px-3 py-2">
        <Icon name={copied ? 'check' : 'share'} size={13} />
        {copied ? (zh ? '已複製' : 'Copied') : (zh ? '分享' : 'Share')}
      </button>
    </div>
  )
}
