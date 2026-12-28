'use client'
import { useState, useEffect, useCallback, useRef } from 'react'
import Image from 'next/image'
import { photoUrl } from '@/lib/photo'
import type { Location, PendingLocation, Category, Source, LocationTag, TempleInfo } from '@/lib/types'
import type { DiaryEntry } from '@/lib/diary'
import { resolveTag as resolveSiteTag } from '@/lib/tags'
import { visitStatus, isWeekly, isExpired } from '@/lib/visit'
import type { TempleRoute } from '@/lib/templeRoutes'

type Tab = 'pending' | 'approved' | 'temple' | 'add' | 'diary'

const SOURCE_LABEL: Record<Source, string> = {
  tiktok: 'TikTok', instagram: 'IG', pantip: 'Pantip',
  wongnai: 'Wongnai', googlemaps: 'Google Maps', media: '媒體報導', manual: '手動新增',
}
const SOURCE_STYLE: Record<Source, string> = {
  tiktok: 'bg-green-50 text-green-700 border-green-200',
  instagram: 'bg-purple-50 text-purple-700 border-purple-200',
  pantip: 'bg-orange-50 text-orange-700 border-orange-200',
  wongnai: 'bg-red-50 text-red-700 border-red-200',
  googlemaps: 'bg-blue-50 text-blue-700 border-blue-200',
  media: 'bg-teal-50 text-teal-700 border-teal-200',
  manual: 'bg-gray-50 text-gray-600 border-gray-200',
}

const TAG_OPTIONS: { value: LocationTag; emoji: string; zh: string; hint: string }[] = [
  { value: 'trending',    emoji: '🔥', zh: '話題爆紅', hint: '社群正在瘋傳，高流量話題' },
  { value: 'hidden_gem',  emoji: '🗺', zh: '在地私藏', hint: '在地人才知道，觀光客少' },
  { value: 'evergreen',   emoji: '📌', zh: '經典必訪', hint: '不敗經典，來曼谷必訪代表店' },
]

// 待審的店照原樣顯示；已上架的店顯示網站上實際的標籤（爆紅超過兩個月已自動退回）
function resolveTag(item: Location | PendingLocation): LocationTag {
  if ('scraped_at' in item) return (item.tag as LocationTag) ?? 'evergreen'
  return resolveSiteTag(item as Location)
}

// Scoring widget — helper only, not persisted
function ScoringWidget({ onApply }: { onApply?: (tag: LocationTag) => void }) {
  const [scores, setScores] = useState({ social: 0, verified: 0, recency: 0, utility: 0 })
  const total = scores.social + scores.verified + scores.recency + scores.utility
  const criteria = [
    { key: 'social',   label: '社群訊號', max: 40, hint: '被多少帳號提及、互動量' },
    { key: 'verified', label: '親身確認', max: 30, hint: '你親自去過 / 有可信照片' },
    { key: 'recency',  label: '時效性',   max: 20, hint: '近3個月有提及' },
    { key: 'utility',  label: '旅客實用', max: 10, hint: '台灣人容易抵達、合適' },
  ] as const
  const getTag = (): LocationTag => {
    if (total >= 70) return 'trending'
    if (total >= 50 && scores.social <= 20) return 'hidden_gem'
    return 'evergreen'
  }
  const suggestedTag = TAG_OPTIONS.find(t => t.value === getTag())!
  return (
    <div className="border border-gray-100 rounded-xl p-3 bg-white mt-2">
      <p className="text-[10px] font-black text-gray-400 uppercase tracking-wide mb-2">評分輔助工具</p>
      <div className="space-y-1.5">
        {criteria.map(({ key, label, max, hint }) => (
          <div key={key}>
            <div className="flex items-center justify-between mb-0.5">
              <span className="text-[10px] font-semibold text-gray-600">{label} <span className="text-gray-300">({hint})</span></span>
              <span className="text-[10px] font-bold text-gray-500">{scores[key]}/{max}</span>
            </div>
            <input
              type="range" min={0} max={max} value={scores[key]}
              onChange={e => setScores(s => ({ ...s, [key]: Number(e.target.value) }))}
              className="w-full h-1.5 accent-indigo-500"
            />
          </div>
        ))}
      </div>
      <div className="mt-2 flex items-center justify-between">
        <span className="text-[11px] font-black text-gray-700">總分 {total}/100</span>
        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-bold bg-indigo-50 text-indigo-600 px-2 py-0.5 rounded-full">
            建議：{suggestedTag.emoji} {suggestedTag.zh}
          </span>
          {onApply && (
            <button
              type="button"
              onClick={() => onApply(suggestedTag.value)}
              className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-600 text-white hover:bg-indigo-500 transition-colors"
            >
              套用
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// ---- AUTH OVERLAY ----
function AuthOverlay({ onAuth }: { onAuth: () => void }) {
  const [pw, setPw] = useState('')
  const [err, setErr] = useState(false)

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    const res = await fetch('/api/admin/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: pw }),
    })
    if (res.ok) {
      sessionStorage.setItem('admin_authed', '1')
      onAuth()
    } else {
      setErr(true)
    }
  }

  return (
    <div className="fixed inset-0 bg-[#0f172a] flex items-center justify-center">
      <form onSubmit={submit} className="bg-white rounded-2xl p-8 w-80 shadow-2xl">
        <h1 className="text-xl font-black text-[#0f172a] mb-1">曼谷人</h1>
        <p className="text-sm text-gray-400 mb-6">BKK LOCAL Admin</p>
        <input
          type="password"
          value={pw}
          onChange={(e) => { setPw(e.target.value); setErr(false) }}
          placeholder="輸入密碼"
          className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm outline-none focus:border-indigo-400 mb-3"
        />
        {err && <p className="text-xs text-red-500 mb-3">密碼錯誤</p>}
        <button type="submit" className="w-full bg-[#0f172a] text-white rounded-xl py-3 text-sm font-bold">
          登入
        </button>
      </form>
    </div>
  )
}

// ---- PENDING CARD ----
function PendingCard({
  item,
  onApprove,
  onReject,
  onUpdate,
  isDuplicate,
}: {
  item: PendingLocation
  onApprove: (id: string, category: Category, tag: LocationTag) => void
  onReject: (id: string) => void
  onUpdate: (id: string, updates: Partial<PendingLocation>) => void
  isDuplicate?: boolean
}) {
  const [editing, setEditing] = useState(false)
  const [showScoring, setShowScoring] = useState(false)
  const [saving, setSaving] = useState(false)
  const [suggestingNote, setSuggestingNote] = useState(false)
  const [regenerating, setRegenerating] = useState(false)
  const [webGenerating, setWebGenerating] = useState(false)
  const [copied, setCopied] = useState(false)
  const [pasteBox, setPasteBox] = useState('')
  const [form, setForm] = useState({
    name_zh: item.name_zh || '',
    name_en: item.name_en,
    description_zh: item.description_zh || '',
    description_en: item.description_en || '',
    category: (item.category as Category) || 'food' as Category,
    tag: resolveTag(item),
    rating: item.rating,
    price_range: item.price_range,
    area: (item as PendingLocation & { area?: string }).area ?? '',
    address: item.address,
    highlights: (item.highlights ?? []).join(', '),
    curator_note: item.curator_note ?? '',
    social_embed_url: item.social_embed_url ?? '',
  })

  const raw = item.photos[0] ?? ''
  // 走自家照片代理（與前台卡片同一個網址、共用快取），不要每次開後台都直接向 Google 計費
  const photo = raw.startsWith('places/')
    ? photoUrl(raw, 480)
    : raw || 'https://images.unsplash.com/photo-1508009603885-50cf7c579365?w=220&h=120&fit=crop'

  async function save() {
    setSaving(true)
    const updates = {
      ...form,
      highlights: form.highlights ? form.highlights.split(',').map(s => s.trim()).filter(Boolean) : [],
      price_range: Number(form.price_range) as 1|2|3|4,
      rating: Number(form.rating),
      curator_note: form.curator_note || undefined,
      social_embed_url: form.social_embed_url || undefined,
    }
    await fetch('/api/pending', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: item.id, ...updates }),
    })
    onUpdate(item.id, updates)
    setSaving(false)
    setEditing(false)
  }

  // 點標籤就存回待審資料：「一鍵全部上架」讀的是伺服器上的待審，只改畫面的話標籤會被丟掉
  function pickTag(tag: LocationTag) {
    setForm(f => ({ ...f, tag }))
    onUpdate(item.id, { tag })
    fetch('/api/pending', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id, tag }) }).catch(() => {})
  }

  async function saveAndApprove() {
    await save()
    onApprove(item.id, form.category, form.tag)
  }

  function copyNameLink() {
    const text = [item.name_en, item.source_url].filter(Boolean).join('\n')
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    })
  }

  function applyPaste() {
    const raw = pasteBox.trim()
    if (!raw) return
    // 找英文段起點（🇬🇧 / 🇺🇸 旗子，或 "English" 字樣）。國旗 = 兩個 regional indicator surrogate pairs
    const idx = raw.search(/🇬🇧|🇺🇸|\bEnglish\b/)
    let zhPart = raw, enPart = ''
    if (idx > 0) { zhPart = raw.slice(0, idx); enPart = raw.slice(idx) }
    const clean = (s: string) =>
      s.replace(/\*\*/g, '')                                        // 去 Markdown 粗體 **
       .replace(/__/g, '')                                          // 去 Markdown 粗體 __
       .replace(/[-*_=]{3,}/g, '')                                  // 去分隔線 --- *** ===（單字內 1-2 個連字號不受影響）
       .replace(/^\s+/, '')
       .replace(/^(?:\uD83C[\uDDE6-\uDDFF]\s*){1,2}/, '')           // 去開頭國旗
       .replace(/^\s*(繁體中文|中文|英文|English|EN|ZH)\s*[:：]?\s*/i, '') // 去開頭標籤
       .replace(/\n{3,}/g, '\n\n')                                  // 收斂多餘空行
       .trim()
    const zh = clean(zhPart)
    const en = clean(enPart)
    setForm(f => ({
      ...f,
      description_zh: zh || f.description_zh,
      description_en: en || f.description_en,
    }))
    setPasteBox('')
  }

  const inp = 'w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-indigo-400'

  return (
    <div className="bg-white rounded-2xl overflow-hidden border border-transparent hover:border-indigo-200 transition-colors">
      <div className="flex">
        <div className="relative w-28 shrink-0">
          <Image src={photo} alt={item.name_en} fill className="object-cover" sizes="112px" unoptimized={raw.startsWith('places/')} />
        </div>
        <div className="flex-1 p-4">
          <div className="flex items-start justify-between gap-2 mb-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <h3 className="font-bold text-[#0f172a] text-sm leading-tight">{form.name_zh || form.name_en}</h3>
              {isDuplicate && (
                <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 border border-amber-300 shrink-0">
                  ⚠️ 可能已上架
                </span>
              )}
            </div>
            <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${SOURCE_STYLE[item.source]}`}>
              {SOURCE_LABEL[item.source]}
            </span>
          </div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded font-semibold">{form.category}</span>
            <span className="text-[10px] font-bold text-amber-500">★ {Number(form.rating).toFixed(1)}</span>
            <span className="text-[10px] text-gray-400 truncate">{form.address}</span>
          </div>
          <p className="text-xs text-gray-500 line-clamp-2 mb-2">{form.description_zh || form.description_en}</p>

          {/* 為什麼紅：找熱點爬蟲留下的出處 */}
          {(item.evidence?.length ?? 0) > 0 && (
            <div className="mb-2.5 rounded-lg bg-orange-50 border border-orange-100 px-2.5 py-2">
              <p className="text-[10px] font-black text-orange-700 mb-1">
                🔥 近一個月被 {item.mentions ?? item.evidence!.length} 個來源提到
              </p>
              <ul className="space-y-1">
                {item.evidence!.map((e) => (
                  <li key={e.url} className="text-[11px] leading-snug text-gray-600">
                    <a href={e.url} target="_blank" rel="noopener noreferrer" className="font-bold text-indigo-600 hover:underline">
                      {e.url.replace(/^https?:\/\/(www\.)?/, '').split('/')[0]}
                    </a>
                    {e.quote ? `：${e.quote}` : e.title ? `：${e.title}` : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Inline tag picker */}
          <div className="flex gap-1 mb-2.5 flex-wrap">
            {TAG_OPTIONS.map((t) => (
              <button
                key={t.value}
                onClick={() => pickTag(t.value)}
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border transition-all ${
                  form.tag === t.value
                    ? 'bg-[#0f172a] text-white border-[#0f172a]'
                    : 'bg-white text-gray-400 border-gray-200 hover:border-gray-400 hover:text-gray-600'
                }`}
              >
                {t.emoji} {t.zh}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between">
            {item.source_url ? (
              <a href={item.source_url} target="_blank" rel="noopener noreferrer" className="text-[10px] text-indigo-500 underline truncate max-w-[120px]">
                {item.source_url.replace(/^https?:\/\//, '')}
              </a>
            ) : <span />}
            <div className="flex gap-1.5 shrink-0">
              <button onClick={copyNameLink} title="複製店名＋地圖連結" className={`text-xs font-bold px-2.5 py-1.5 rounded-lg transition-colors ${copied ? 'bg-green-100 text-green-700' : 'bg-blue-50 text-blue-500 hover:bg-blue-100'}`}>
                {copied ? '✓ 已複製' : '📋'}
              </button>
              <button onClick={() => setShowScoring(!showScoring)} title="評分輔助" className="text-xs font-bold px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-500 hover:bg-indigo-100 transition-colors">
                📊
              </button>
              <button onClick={() => setEditing(!editing)} title="編輯" className="text-xs font-bold px-2.5 py-1.5 rounded-lg bg-slate-50 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 transition-colors">
                ✏️
              </button>
              <button onClick={() => onReject(item.id)} className="text-xs font-bold px-3 py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100">
                駁回
              </button>
              <button onClick={() => onApprove(item.id, form.category, form.tag)} className="text-xs font-bold px-3 py-1.5 rounded-lg bg-green-600 text-white hover:bg-green-700">
                上架
              </button>
            </div>
          </div>
        </div>
      </div>

      {showScoring && (
        <div className="border-t border-gray-100 px-4 pb-3 pt-3 bg-gray-50">
          <ScoringWidget onApply={pickTag} />
        </div>
      )}

      {editing && (
        <div className="border-t border-gray-100 p-4 bg-gray-50 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <div><p className="text-[10px] font-semibold text-gray-500 mb-1">中文名稱</p><input className={inp} value={form.name_zh} onChange={e => setForm(f => ({...f, name_zh: e.target.value}))} /></div>
            <div><p className="text-[10px] font-semibold text-gray-500 mb-1">English Name</p><input className={inp} value={form.name_en} onChange={e => setForm(f => ({...f, name_en: e.target.value}))} /></div>
            <div className="col-span-2 bg-indigo-50/60 border border-indigo-100 rounded-lg p-2">
              <div className="flex items-center justify-between mb-1">
                <p className="text-[10px] font-bold text-indigo-500">↧ 貼上 AI 回覆（自動拆中英）</p>
                <button
                  type="button"
                  onClick={applyPaste}
                  disabled={!pasteBox.trim()}
                  className="text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-indigo-500 text-white hover:bg-indigo-600 disabled:opacity-40 transition-colors"
                >
                  拆分填入 ↓
                </button>
              </div>
              <textarea
                className={inp}
                rows={3}
                placeholder="把 AI 輸出的中英整段貼進來（例如「🇹🇼 中文… 🇬🇧 English…」），按「拆分填入」自動分到下面欄位"
                value={pasteBox}
                onChange={e => setPasteBox(e.target.value)}
              />
            </div>

            <div className="col-span-2">
              <div className="flex items-center justify-between mb-1">
                <p className="text-[10px] font-semibold text-gray-500">中文描述</p>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={webGenerating || regenerating}
                    onClick={async () => {
                      setWebGenerating(true)
                      try {
                        const res = await fetch('/api/generate-description', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          body: JSON.stringify({
                            name_en: form.name_en,
                            address: form.address,
                            source_url: item.source_url,
                            category: form.category,
                            evidence: item.evidence,
                            web: true,
                          }),
                        })
                        const data = await res.json()
                        if (res.ok && data.description_zh) {
                          setForm(f => ({
                            ...f,
                            description_zh: data.description_zh,
                            description_en: data.description_en || f.description_en,
                            ...(data.tag ? { tag: data.tag } : {}),
                          }))
                        } else {
                          alert('生成失敗：' + (data.error ?? '未知錯誤'))
                        }
                      } catch (e) {
                        alert('生成失敗：' + (e instanceof Error ? e.message : String(e)))
                      }
                      setWebGenerating(false)
                    }}
                    className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-50 text-blue-600 hover:bg-blue-100 disabled:opacity-50 transition-colors"
                  >
                    {webGenerating ? '查證中...' : '🌐 上網查證生成（約 US$1）'}
                  </button>
                  <button
                    type="button"
                    disabled={regenerating || webGenerating}
                    onClick={async () => {
                      setRegenerating(true)
                      const res = await fetch('/api/quickimport', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ name: form.name_en, mapsUrl: item.source_url, category: form.category }),
                      })
                      if (res.ok) {
                        const data = await res.json()
                        setForm(f => ({
                          ...f,
                          description_zh: data.description_zh ?? f.description_zh,
                          description_en: data.description_en ?? f.description_en,
                          highlights: (data.highlights ?? []).join(', ') || f.highlights,
                          category: data.category ?? f.category,
                        }))
                      }
                      setRegenerating(false)
                    }}
                    className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-orange-50 text-orange-600 hover:bg-orange-100 disabled:opacity-50 transition-colors"
                  >
                    {regenerating ? '生成中...' : '🔄 快速重生成'}
                  </button>
                </div>
              </div>
              <textarea className={inp} rows={2} value={form.description_zh} onChange={e => setForm(f => ({...f, description_zh: e.target.value}))} />
            </div>
            <div className="col-span-2"><p className="text-[10px] font-semibold text-gray-500 mb-1">English Description</p><textarea className={inp} rows={2} value={form.description_en} onChange={e => setForm(f => ({...f, description_en: e.target.value}))} /></div>
            <div>
              <p className="text-[10px] font-semibold text-gray-500 mb-1">分類</p>
              <select className={inp} value={form.category} onChange={e => setForm(f => ({...f, category: e.target.value as Category}))}>
                {(['food','cafe','shopping','nightlife','hotel','attraction','temple'] as Category[]).map(c => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <p className="text-[10px] font-semibold text-indigo-600 mb-1">標籤分類</p>
              <select className={inp} value={form.tag} onChange={e => setForm(f => ({...f, tag: e.target.value as LocationTag}))}>
                {TAG_OPTIONS.map(t => <option key={t.value} value={t.value}>{t.emoji} {t.zh}</option>)}
              </select>
            </div>
            <div><p className="text-[10px] font-semibold text-gray-500 mb-1">評分</p><input type="number" min="0" max="5" step="0.1" className={inp} value={form.rating} onChange={e => setForm(f => ({...f, rating: Number(e.target.value)}))} /></div>
            <div>
              <p className="text-[10px] font-semibold text-gray-500 mb-1">價位 (1–4)</p>
              <select className={inp} value={form.price_range} onChange={e => setForm(f => ({...f, price_range: Number(e.target.value) as 1|2|3|4}))}>
                {[1,2,3,4].map(n => <option key={n} value={n}>{'$'.repeat(n)}</option>)}
              </select>
            </div>
            <div><p className="text-[10px] font-semibold text-gray-500 mb-1">區域</p><input className={inp} placeholder="e.g. Thonglor" value={form.area ?? ''} onChange={e => setForm(f => ({...f, area: e.target.value}))} /></div>
            <div className="col-span-2"><p className="text-[10px] font-semibold text-gray-500 mb-1">地址</p><input className={inp} value={form.address} onChange={e => setForm(f => ({...f, address: e.target.value}))} /></div>
            <div className="col-span-2"><p className="text-[10px] font-semibold text-gray-500 mb-1">亮點（逗號分隔）</p><input className={inp} value={form.highlights} onChange={e => setForm(f => ({...f, highlights: e.target.value}))} /></div>
            <div className="col-span-2">
              <div className="flex items-center justify-between mb-1">
                <p className="text-[10px] font-semibold text-indigo-500">💬 在地人怎麼說（選填）</p>
                <button
                  type="button"
                  disabled={suggestingNote}
                  onClick={async () => {
                    setSuggestingNote(true)
                    const res = await fetch('/api/suggest-note', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name_en: form.name_en, description_zh: form.description_zh }) })
                    const { note } = await res.json()
                    if (note) setForm(f => ({ ...f, curator_note: note }))
                    setSuggestingNote(false)
                  }}
                  className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-50 text-violet-600 hover:bg-violet-100 disabled:opacity-50 transition-colors"
                >
                  {suggestingNote ? 'AI 生成中...' : '✨ AI 建議'}
                </button>
              </div>
              <textarea className={inp} rows={2} placeholder="你自己的觀察，1–2句即可" value={form.curator_note} onChange={e => setForm(f => ({...f, curator_note: e.target.value}))} />
            </div>
            <div className="col-span-2"><p className="text-[10px] font-semibold text-gray-500 mb-1">社群貼文 URL（TikTok / IG）</p><input className={inp} value={form.social_embed_url} onChange={e => setForm(f => ({...f, social_embed_url: e.target.value}))} placeholder="https://www.tiktok.com/..." /></div>
          </div>
          <div className="flex gap-2 pt-1">
            <button onClick={save} disabled={saving} className="flex-1 bg-[#0f172a] text-white text-xs font-bold rounded-xl py-2 disabled:opacity-50">
              {saving ? '儲存中...' : '儲存'}
            </button>
            <button onClick={saveAndApprove} disabled={saving} className="flex-1 bg-green-600 text-white text-xs font-bold rounded-xl py-2 hover:bg-green-700 disabled:opacity-50">
              {saving ? '處理中...' : '儲存並上架'}
            </button>
            <button onClick={() => setEditing(false)} className="px-4 bg-gray-200 text-gray-600 text-xs font-bold rounded-xl py-2">
              取消
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// ---- PHOTO MANAGER ----
// 地點照片管理：拖拉縮圖排序（第一張 = 封面）、刪除、貼網址新增
// 剛上傳的照片在正式站要等部署完才有檔案，這段時間先用瀏覽器裡的縮圖預覽
const uploadedPreview = new Map<string, string>()

// 影片封面：只用在首頁「曼谷人帶你去」和 /ig 頁，其他地方顯示上面的店家照片。選了檔案就直接存
function VideoCoverField({ item, onUpdate }: { item: Location; onUpdate: (id: string, updates: Partial<Location>) => void | Promise<unknown> }) {
  const [cover, setCover] = useState(item.video_cover ?? '')
  const [busy, setBusy] = useState(false)
  async function upload(files: FileList | null) {
    const file = files?.[0]
    if (!file) return
    setBusy(true)
    try {
      const [photo, thumb] = await Promise.all([resizePhoto(file), resizePhoto(file, 480)])
      const res = await fetch('/api/photos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id, photo, thumb }) })
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `HTTP ${res.status}`)
      const path = (await res.json()).path as string
      uploadedPreview.set(path, thumb)
      await onUpdate(item.id, { video_cover: path })
      setCover(path)
    } catch (e) {
      alert('封面上傳失敗：' + (e instanceof Error ? e.message : String(e)))
    } finally {
      setBusy(false)
    }
  }
  async function clear() {
    await onUpdate(item.id, { video_cover: '' })
    setCover('')
  }
  return (
    <div className="col-span-2 flex items-center gap-3 bg-pink-50 rounded-xl p-2.5">
      <div className="w-14 h-20 rounded-lg overflow-hidden bg-white shrink-0 border border-pink-100">
        {cover && <img src={uploadedPreview.get(cover) ?? photoUrl(cover, 200)} alt="" className="w-full h-full object-cover" />}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-xs font-bold text-pink-700">影片封面</p>
        <p className="text-[10px] text-pink-600/80 leading-snug">只顯示在首頁「曼谷人帶你去」和 /ig 頁，其他地方用店家照片。選好檔案會直接存。</p>
        <div className="flex gap-2 mt-1.5">
          <label className={`text-[11px] font-bold px-2.5 py-1 rounded-lg bg-pink-600 text-white cursor-pointer ${busy ? 'opacity-50 pointer-events-none' : 'hover:bg-pink-500'}`}>
            {busy ? '上傳中...' : cover ? '換封面' : '上傳封面'}
            <input type="file" accept="image/*" className="hidden" onChange={(e) => { upload(e.target.files); e.target.value = '' }} />
          </label>
          {cover && !busy && <button type="button" onClick={clear} className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-white text-pink-700 hover:bg-pink-100">移除</button>}
        </div>
      </div>
    </div>
  )
}

function PhotoManager({ photos, onChange, locationId }: { photos: string[]; onChange: (photos: string[]) => void; locationId?: string }) {
  const [dragIdx, setDragIdx] = useState<number | null>(null)
  const [newUrl, setNewUrl] = useState('')
  const [uploading, setUploading] = useState(false)

  function move(from: number, to: number) {
    if (to < 0 || to >= photos.length) return
    const next = [...photos]
    const [item] = next.splice(from, 1)
    next.splice(to, 0, item)
    onChange(next)
  }

  function addPhoto() {
    const url = newUrl.trim()
    if (!url) return
    if (!/^https?:\/\//.test(url) && !url.startsWith('places/')) {
      alert('請貼完整圖片網址（https://...）或 Google Places 照片 ref（places/...）')
      return
    }
    onChange([...photos, url])
    setNewUrl('')
  }

  // 從電腦選照片上傳：先在瀏覽器縮到長邊 1400px，存成網站自己的檔案
  async function upload(files: FileList | null) {
    if (!files?.length || !locationId) return
    setUploading(true)
    const added: string[] = []
    for (const file of Array.from(files)) {
      // 大圖給地點頁，480px 小圖給卡片封面（跟 Google 照片的 0-480.jpg 一樣）
      const [photo, thumb] = await Promise.all([resizePhoto(file), resizePhoto(file, 480)])
      const res = await fetch('/api/photos', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: locationId, photo, thumb }) })
      if (res.ok) {
        const path = (await res.json()).path
        uploadedPreview.set(path, thumb)
        added.push(path)
      }
    }
    setUploading(false)
    if (added.length) onChange([...photos, ...added])
  }

  return (
    <div className="col-span-2">
      <p className="text-xs font-bold text-gray-600 mb-1.5">
        照片 <span className="font-normal text-gray-400">第一張是封面。按「設為封面」或拖拉調整順序，改完記得按儲存</span>
      </p>
      <div className="flex flex-wrap gap-2.5 mb-2">
        {photos.map((url, i) => (
          <div key={`${url}-${i}`} className="w-28">
            <div
              draggable
              onDragStart={(e) => { setDragIdx(i); e.dataTransfer.effectAllowed = 'move' }}
              onDragOver={(e) => {
                e.preventDefault()
                if (dragIdx === null || dragIdx === i) return
                move(dragIdx, i)
                setDragIdx(i)
              }}
              onDragEnd={() => setDragIdx(null)}
              className={`relative w-28 h-28 rounded-xl overflow-hidden border-2 cursor-grab active:cursor-grabbing group/photo ${
                dragIdx === i ? 'opacity-40 border-indigo-400' : i === 0 ? 'border-amber-400' : 'border-transparent'
              }`}
            >
              <img src={uploadedPreview.get(url) ?? photoUrl(url, 200)} alt="" className="w-full h-full object-cover pointer-events-none" />
              {i === 0 && (
                <span className="absolute bottom-0 inset-x-0 bg-amber-400/90 text-amber-900 text-[10px] font-black text-center py-0.5">封面</span>
              )}
              <button
                type="button"
                title="刪除這張"
                onClick={() => { if (confirm('確定刪除這張照片？')) onChange(photos.filter((_, j) => j !== i)) }}
                className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/60 text-white text-[11px] font-bold leading-none"
              >
                ✕
              </button>
            </div>
            {i > 0 && (
              <button type="button" onClick={() => move(i, 0)}
                className="mt-1 w-full text-[11px] font-bold py-1 rounded-lg bg-amber-50 text-amber-700 hover:bg-amber-100">
                設為封面
              </button>
            )}
          </div>
        ))}
        {photos.length === 0 && (
          <p className="text-[11px] text-gray-400 py-3">目前沒有照片</p>
        )}
      </div>
      <div className="flex flex-wrap gap-2">
        {locationId && (
          <label className={`shrink-0 text-xs font-bold px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-500 cursor-pointer ${uploading ? 'opacity-50 pointer-events-none' : ''}`}>
            {uploading ? '上傳中...' : '上傳照片'}
            <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { upload(e.target.files); e.target.value = '' }} />
          </label>
        )}
        <input
          className="flex-1 border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-indigo-400"
          placeholder="或貼圖片網址（https://...），按「加入」"
          value={newUrl}
          onChange={(e) => setNewUrl(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addPhoto() } }}
        />
        <button
          type="button"
          onClick={addPhoto}
          disabled={!newUrl.trim()}
          className="shrink-0 text-xs font-bold px-3 py-1.5 rounded-lg bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-40 transition-colors"
        >
          加入
        </button>
      </div>
    </div>
  )
}

// ---- APPROVED CARD ----
function ApprovedCard({ item, onRemove, onUpdate }: {
  item: Location
  onRemove: (id: string) => void
  onUpdate: (id: string, updates: Partial<Location>) => Promise<boolean>
}) {
  const [editing, setEditing] = useState(false)
  const formFrom = () => ({
    name_zh: item.name_zh,
    name_en: item.name_en,
    name_th: item.name_th ?? '',
    description_zh: item.description_zh,
    description_en: item.description_en,
    category: item.category,
    address: item.address,
    address_th: item.address_th ?? '',
    rating: item.rating,
    price_range: item.price_range,
    highlights: (item.highlights ?? []).join(', '),
    hashtags: (item.hashtags ?? []).join(', '),
    local_ratio: item.local_ratio?.toString() ?? '',
    source: item.source,
    source_url: item.source_url,
    social_embed_url: item.social_embed_url ?? '',
    curator_note: item.curator_note ?? '',
    photos: item.photos ?? [],
    verdict: item.verdict ?? '',
    suitable_for: item.suitable_for ?? '',
    not_for: item.not_for ?? '',
    weekly_reason: item.weekly_reason ?? '',
    expiry_date: item.expiry_date ?? '',
  })
  const [form, setForm] = useState(formFrom)
  // 打開編輯當下的內容。儲存時只送有改過的欄位，不然會用舊值蓋掉別處剛存的（本週理由就是這樣被清空的）
  const [formBase, setFormBase] = useState(form)
  function toggleEdit() {
    if (!editing) { const f = formFrom(); setForm(f); setFormBase(f) }
    setEditing(!editing)
  }
  const [saving, setSaving] = useState(false)
  // 本週入選理由、截止日：勾了本週就在卡片上直接填，不用打開編輯
  const [reason, setReason] = useState(item.weekly_reason ?? '')
  const [expiry, setExpiry] = useState(item.expiry_date ?? '')
  useEffect(() => { setReason(item.weekly_reason ?? '') }, [item.weekly_reason])
  useEffect(() => { setExpiry(item.expiry_date ?? '') }, [item.expiry_date])
  const reasonDirty = reason.trim() !== (item.weekly_reason ?? '')
  const saveReason = () => { if (reasonDirty) onUpdate(item.id, { weekly_reason: reason.trim() }) }
  const visit = visitStatus(item)

  const raw = form.photos[0] ?? ''
  const photo = raw.startsWith('places/')
    ? `https://places.googleapis.com/v1/${raw}/media?maxWidthPx=800&key=${process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY}`
    : raw || 'https://images.unsplash.com/photo-1508009603885-50cf7c579365?w=220&h=120&fit=crop'

  async function save() {
    setSaving(true)
    const updates: Partial<Location> = {
      ...form,
      highlights: form.highlights ? form.highlights.split(',').map(s => s.trim()).filter(Boolean) : [],
      hashtags: form.hashtags ? form.hashtags.split(',').map(s => s.trim()).filter(Boolean) : [],
      local_ratio: form.local_ratio !== '' ? Number(form.local_ratio) : undefined,
      price_range: Number(form.price_range) as 1|2|3|4,
      rating: Number(form.rating),
      source: form.source as Source,
      social_embed_url: form.social_embed_url || undefined,
      curator_note: form.curator_note.trim() || undefined,
      // 清空的欄位存成空字串（undefined 送不到伺服器，舊值會留著）
      verdict: form.verdict.trim(),
      suitable_for: form.suitable_for.trim(),
      not_for: form.not_for.trim(),
      weekly_reason: form.weekly_reason.trim(),
      expiry_date: form.expiry_date,
    }
    const changed = Object.fromEntries(Object.entries(updates).filter(([k]) =>
      JSON.stringify(form[k as keyof typeof form]) !== JSON.stringify(formBase[k as keyof typeof form])
    )) as Partial<Location>
    const ok = Object.keys(changed).length === 0 || await onUpdate(item.id, changed)
    setSaving(false)
    if (ok) setEditing(false)
  }

  const inp = 'w-full border border-gray-200 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-indigo-400'

  return (
    <div className="bg-white rounded-2xl overflow-hidden border border-transparent hover:border-slate-200 transition-colors">
      <div className="flex">
        <div className="relative w-20 shrink-0">
          <Image src={photo} alt={item.name_en} fill className="object-cover" sizes="80px" unoptimized={raw.startsWith('places/')} />
        </div>
        <div className="flex-1 p-3 flex items-center gap-2 min-w-0">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="font-bold text-sm text-[#0f172a] truncate">{item.name_zh || item.name_en}</h3>
              <span className="text-[10px]">{TAG_OPTIONS.find(t => t.value === resolveTag(item))?.emoji}</span>
            </div>
            <p className="text-[10px] text-gray-400">{item.category} · ★ {item.rating}</p>
            {item.closed && (
              <p className="text-[10px] font-bold text-red-600">
                Google 顯示{item.closed === 'permanent' ? '永久歇業，建議下架' : '暫停營業'}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <select
              value={resolveTag(item)}
              onChange={e => onUpdate(item.id, { tag: e.target.value as LocationTag })}
              className="text-[10px] font-bold border border-gray-200 rounded-lg px-1.5 py-1 outline-none focus:border-indigo-400 bg-white"
            >
              {TAG_OPTIONS.map(t => <option key={t.value} value={t.value}>{t.emoji} {t.zh}</option>)}
            </select>
            <select
              value={visit}
              disabled={visit === 'filmed'}
              title={visit === 'filmed' ? '有影片連結，自動算「拍過」' : '到訪狀態：去過才會進首頁私藏、經典區'}
              onChange={e => onUpdate(item.id, { visit_status: e.target.value as 'visited' | 'collected' })}
              className={`text-[10px] font-bold border rounded-lg px-1.5 py-1 outline-none bg-white ${visit === 'collected' ? 'border-gray-200 text-gray-400' : 'border-emerald-200 text-emerald-700'}`}
            >
              {visit === 'filmed' && <option value="filmed">▶ 拍過</option>}
              <option value="visited">✓ 去過</option>
              <option value="collected">收藏待訪</option>
            </select>
            <button
              onClick={() => onUpdate(item.id, { weekly_pick: !item.weekly_pick })}
              title="本週入選：勾了並寫入選理由，才會進首頁「本週曼谷人在瘋什麼」（最多 6 個）"
              className={`text-[10px] font-bold px-2 py-1.5 rounded-lg transition-colors whitespace-nowrap ${item.weekly_pick ? 'bg-rose-100 text-rose-700' : 'bg-slate-50 text-slate-400 hover:bg-rose-50 hover:text-rose-600'}`}
            >
              {item.weekly_pick ? '● 本週' : '○ 本週'}
            </button>
            <button
              onClick={() => onUpdate(item.id, { featured: !item.featured })}
              title="曼谷人帶你去：出現在首頁最上面"
              className={`text-[10px] font-bold px-2 py-1.5 rounded-lg transition-colors whitespace-nowrap ${item.featured ? 'bg-amber-100 text-amber-700' : 'bg-slate-50 text-slate-400 hover:bg-amber-50 hover:text-amber-600'}`}
            >
              {item.featured ? '★ 帶你去' : '☆ 帶你去'}
            </button>
            <button
              onClick={toggleEdit}
              className="text-xs font-bold px-2 py-1.5 rounded-lg bg-slate-50 text-slate-500 hover:bg-indigo-50 hover:text-indigo-600 transition-colors"
            >
              ✏️
            </button>
            <button
              onClick={() => { if (confirm(`確定下架「${item.name_zh || item.name_en}」？`)) onRemove(item.id) }}
              className="text-xs font-bold px-2.5 py-1.5 rounded-lg bg-slate-50 text-slate-500 hover:bg-red-50 hover:text-red-600 transition-colors"
            >
              下架
            </button>
          </div>
        </div>
      </div>

      {item.weekly_pick && (
        <div className="border-t border-rose-100 bg-rose-50/50 px-3 py-2 flex flex-wrap items-center gap-2">
          <input
            className="flex-1 min-w-[180px] border border-rose-200 rounded-lg px-2.5 py-1.5 text-xs outline-none focus:border-rose-400 bg-white"
            placeholder="為什麼這週紅（必填，例：聖誕限定、剛開幕、社群洗版中）"
            value={reason}
            onChange={e => setReason(e.target.value)}
            onBlur={saveReason}
            // 選字中的 Enter 是確認注音，不能當成儲存
            onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur() }}
          />
          <button
            onClick={saveReason}
            disabled={!reasonDirty}
            className="text-[10px] font-bold px-2.5 py-1.5 rounded-lg bg-rose-600 text-white disabled:bg-gray-200 disabled:text-gray-400"
          >
            儲存理由
          </button>
          <label className="flex items-center gap-1 text-[10px] text-gray-500">
            截止日
            <input
              type="date"
              className="border border-rose-200 rounded-lg px-1.5 py-1 text-xs outline-none bg-white"
              value={expiry}
              onChange={e => { setExpiry(e.target.value); onUpdate(item.id, { expiry_date: e.target.value }) }}
            />
          </label>
          {!item.weekly_reason?.trim() && !reasonDirty && <span className="text-[10px] font-bold text-rose-600">還沒寫理由，不會上首頁</span>}
          {reasonDirty
            ? <span className="text-[10px] font-bold text-amber-600">還沒儲存</span>
            : isWeekly(item) && <span className="text-[10px] font-bold text-emerald-600">✓ 已儲存，上傳後會上首頁</span>}
          {isExpired(item) && <span className="text-[10px] font-bold text-rose-600">已過截止日，已自動下架</span>}
        </div>
      )}

      {editing && (
        <div className="border-t border-gray-100 p-4 bg-gray-50 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            {/* 照片放最上面，改封面不用往下找 */}
            <PhotoManager photos={form.photos} onChange={(photos) => setForm(f => ({ ...f, photos }))} locationId={item.id} />
            <VideoCoverField item={item} onUpdate={onUpdate} />
            <div><p className="text-[10px] font-semibold text-gray-500 mb-1">中文名稱</p><input className={inp} value={form.name_zh} onChange={e => setForm(f => ({...f, name_zh: e.target.value}))} /></div>
            <div><p className="text-[10px] font-semibold text-gray-500 mb-1">English Name</p><input className={inp} value={form.name_en} onChange={e => setForm(f => ({...f, name_en: e.target.value}))} /></div>
            <div className="col-span-2"><p className="text-[10px] font-semibold text-gray-500 mb-1">泰文店名</p><input className={inp} value={form.name_th} onChange={e => setForm(f => ({...f, name_th: e.target.value}))} /></div>
            <div className="col-span-2">
              <div className="flex items-center justify-between mb-1">
                <p className="text-[10px] font-semibold text-gray-500">中文描述</p>
                <AiDescribeButton form={{ ...form, source_url: item.source_url }} onResult={d => setForm(f => ({ ...f, description_zh: d.description_zh, description_en: d.description_en || f.description_en }))} />
              </div>
              <textarea className={inp} rows={2} value={form.description_zh} onChange={e => setForm(f => ({...f, description_zh: e.target.value}))} />
            </div>
            <div className="col-span-2"><p className="text-[10px] font-semibold text-gray-500 mb-1">English Description</p><textarea className={inp} rows={2} value={form.description_en} onChange={e => setForm(f => ({...f, description_en: e.target.value}))} /></div>
            <div className="col-span-2"><p className="text-[10px] font-semibold text-gray-500 mb-1">地址</p><input className={inp} value={form.address} onChange={e => setForm(f => ({...f, address: e.target.value}))} /></div>
            <div className="col-span-2"><p className="text-[10px] font-semibold text-gray-500 mb-1">泰文地址</p><input className={inp} value={form.address_th} onChange={e => setForm(f => ({...f, address_th: e.target.value}))} /></div>
            <div className="col-span-2">
              <p className="text-[10px] font-semibold text-gray-500 mb-1">分類</p>
              <select className={inp} value={form.category} onChange={e => setForm(f => ({...f, category: e.target.value as Category}))}>
                {([['food','美食'],['cafe','咖啡廳'],['nightlife','夜生活'],['shopping','購物'],['hotel','飯店'],['attraction','景點'],['temple','拜拜']] as [Category, string][]).map(([v, label]) => <option key={v} value={v}>{label}</option>)}
              </select>
            </div>
            <div>
              <p className="text-[10px] font-semibold text-gray-500 mb-1">來源</p>
              <select className={inp} value={form.source} onChange={e => setForm(f => ({...f, source: e.target.value as Source}))}>
                {(['googlemaps','tiktok','instagram','pantip','wongnai','media','manual'] as Source[]).map(s => <option key={s} value={s}>{SOURCE_LABEL[s]}</option>)}
              </select>
            </div>
            <div><p className="text-[10px] font-semibold text-gray-500 mb-1">評分</p><input type="number" min="0" max="5" step="0.1" className={inp} value={form.rating} onChange={e => setForm(f => ({...f, rating: Number(e.target.value)}))} /></div>
            <div><p className="text-[10px] font-semibold text-gray-500 mb-1">價位 (1–4)</p><input type="number" min="1" max="4" className={inp} value={form.price_range} onChange={e => setForm(f => ({...f, price_range: e.target.value as unknown as 1|2|3|4}))} /></div>
            <div className="col-span-2"><p className="text-[10px] font-semibold text-gray-500 mb-1">亮點（逗號分隔）</p><input className={inp} value={form.highlights} onChange={e => setForm(f => ({...f, highlights: e.target.value}))} /></div>
            <div className="col-span-2"><p className="text-[10px] font-semibold text-gray-500 mb-1">Hashtags（逗號分隔）</p><input className={inp} value={form.hashtags} onChange={e => setForm(f => ({...f, hashtags: e.target.value}))} /></div>
            <div><p className="text-[10px] font-semibold text-gray-500 mb-1">在地客 %</p><input type="number" min="0" max="100" className={inp} value={form.local_ratio} onChange={e => setForm(f => ({...f, local_ratio: e.target.value}))} /></div>
            <div className="col-span-2">
              <p className="text-[10px] font-semibold text-indigo-500 mb-1">曼谷人一句話（15 字內，卡片優先顯示）<span className={form.verdict.length > 15 ? 'text-rose-600' : 'text-gray-400'}> {form.verdict.length}/15</span></p>
              <input className={inp} placeholder="例：下班後最想去的那種地方" value={form.verdict} onChange={e => setForm(f => ({...f, verdict: e.target.value}))} />
            </div>
            <div><p className="text-[10px] font-semibold text-gray-500 mb-1">適合誰（一句）</p><input className={inp} placeholder="例：想安靜工作的人" value={form.suitable_for} onChange={e => setForm(f => ({...f, suitable_for: e.target.value}))} /></div>
            <div><p className="text-[10px] font-semibold text-gray-500 mb-1">不適合誰（一句）</p><input className={inp} placeholder="例：趕行程只想打卡的人" value={form.not_for} onChange={e => setForm(f => ({...f, not_for: e.target.value}))} /></div>
            <div><p className="text-[10px] font-semibold text-gray-500 mb-1">本週入選理由</p><input className={inp} placeholder="例：聖誕限定" value={form.weekly_reason} onChange={e => setForm(f => ({...f, weekly_reason: e.target.value}))} /></div>
            <div><p className="text-[10px] font-semibold text-gray-500 mb-1">快閃／展覽截止日</p><input type="date" className={inp} value={form.expiry_date} onChange={e => setForm(f => ({...f, expiry_date: e.target.value}))} /></div>
            <div className="col-span-2"><p className="text-[10px] font-semibold text-indigo-500 mb-1">💬 在地人怎麼說（你自己的感受，1–2 句）</p><textarea className={inp} rows={2} placeholder="例如：貝果很有嚼勁，我最推蜂蜜薩拉米" value={form.curator_note} onChange={e => setForm(f => ({...f, curator_note: e.target.value}))} /></div>
            <div className="col-span-2"><p className="text-[10px] font-semibold text-gray-500 mb-1">影片連結 reel_url（IG Reel / TikTok，有填就算「曼谷人拍過」）（TikTok / Instagram）</p><input className={inp} value={form.social_embed_url} onChange={e => setForm(f => ({...f, social_embed_url: e.target.value}))} placeholder="https://www.tiktok.com/@.../video/... 或 https://www.instagram.com/p/..." /></div>
          </div>
          <div className="flex gap-2 pt-1">
            <button onClick={save} disabled={saving} className="flex-1 bg-[#0f172a] text-white text-xs font-bold rounded-xl py-2 disabled:opacity-50">
              {saving ? '儲存中...' : '儲存'}
            </button>
            <button onClick={() => setEditing(false)} className="px-4 bg-gray-200 text-gray-600 text-xs font-bold rounded-xl py-2">
              取消
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// ---- MANUAL ADD FORM ----
// ── 拜拜：每間廟的參拜內容（神明、求什麼、怎麼拜、供品、注意事項、泰文）
const lines = (s: string) => s.split('\n').map(x => x.trim()).filter(Boolean)

function TempleCard({ item, onUpdate, onRemove }: {
  item: Location
  onUpdate: (id: string, updates: Partial<Location>) => Promise<unknown> | void
  onRemove: (id: string) => Promise<void>
}) {
  const t = item.temple ?? { deity_zh: '', wishes_zh: [], steps_zh: [], offerings_zh: [] }
  const init = () => ({
    name_zh: item.name_zh,
    name_en: item.name_en,
    name_th: item.name_th ?? '',
    description_zh: item.description_zh,
    description_en: item.description_en,
    deity: t.deity_zh,
    wishes: t.wishes_zh.join('\n'),
    steps: t.steps_zh.join('\n'),
    offerings: t.offerings_zh.join('\n'),
    hours: t.hours_zh ?? '',
    tips: (t.tips_zh ?? []).join('\n'),
    thai: (t.thai ?? []).map(x => `${x.th} | ${x.read} | ${x.zh}${x.en ? ` | ${x.en}` : ''}`).join('\n'),
    deity_en: t.deity_en ?? '',
    wishes_en: (t.wishes_en ?? []).join('\n'),
    steps_en: (t.steps_en ?? []).join('\n'),
    offerings_en: (t.offerings_en ?? []).join('\n'),
    hours_en: t.hours_en ?? '',
    tips_en: (t.tips_en ?? []).join('\n'),
    photos: item.photos,
  })
  const [open, setOpen] = useState(!t.deity_zh)
  const [f, setF] = useState(init)
  const [saving, setSaving] = useState(false)
  const set = (k: Exclude<keyof ReturnType<typeof init>, 'photos'>) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF(prev => ({ ...prev, [k]: e.target.value }))

  async function save() {
    setSaving(true)
    const temple: TempleInfo = {
      deity_zh: f.deity.trim(),
      wishes_zh: lines(f.wishes),
      steps_zh: lines(f.steps),
      offerings_zh: lines(f.offerings),
      ...(f.hours.trim() ? { hours_zh: f.hours.trim() } : {}),
      ...(lines(f.tips).length ? { tips_zh: lines(f.tips) } : {}),
      ...(lines(f.thai).length ? {
        thai: lines(f.thai).map(l => { const [th = '', read = '', zh = '', en = ''] = l.split('|').map(x => x.trim()); return { th, read, zh, ...(en ? { en } : {}) } }).filter(x => x.th),
      } : {}),
      ...(f.deity_en.trim() ? { deity_en: f.deity_en.trim() } : {}),
      ...(lines(f.wishes_en).length ? { wishes_en: lines(f.wishes_en) } : {}),
      ...(lines(f.steps_en).length ? { steps_en: lines(f.steps_en) } : {}),
      ...(lines(f.offerings_en).length ? { offerings_en: lines(f.offerings_en) } : {}),
      ...(f.hours_en.trim() ? { hours_en: f.hours_en.trim() } : {}),
      ...(lines(f.tips_en).length ? { tips_en: lines(f.tips_en) } : {}),
    }
    // 網址（slug）已存在資料裡，改英文名不會讓原本的網址失效
    await onUpdate(item.id, { name_zh: f.name_zh.trim(), name_en: f.name_en.trim() || item.name_en, name_th: f.name_th.trim() || undefined, description_zh: f.description_zh.trim(), description_en: f.description_en.trim(), photos: f.photos, temple })
    setSaving(false)
    setOpen(false)
  }

  const input = 'w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-slate-400'
  const field = (label: string, hint: string, el: React.ReactNode) => (
    <label className="block">
      <span className="text-xs font-bold text-slate-600">{label}</span>
      {hint && <span className="text-[11px] text-slate-400 ml-2">{hint}</span>}
      <div className="mt-1">{el}</div>
    </label>
  )

  return (
    <div className={`bg-white rounded-2xl shadow-sm overflow-hidden ${open ? 'xl:col-span-2' : ''}`}>
      <button onClick={() => setOpen(o => !o)} className="w-full flex items-center gap-3 p-3 text-left hover:bg-slate-50">
        {item.photos[0]
          ? <Image src={photoUrl(item.photos[0], 480)} alt="" width={64} height={64} className="w-16 h-16 rounded-lg object-cover shrink-0" unoptimized />
          : <div className="w-16 h-16 rounded-lg bg-slate-100 shrink-0" />}
        <div className="flex-1 min-w-0">
          <p className="font-bold text-slate-800 truncate">{item.name_zh}</p>
          <p className="text-xs text-slate-400 truncate">{item.name_en}</p>
          {t.deity_zh
            ? <p className="text-xs text-slate-500 mt-0.5 truncate">主祀：{t.deity_zh}</p>
            : <p className="text-xs font-bold text-amber-600 mt-0.5">還沒填參拜內容</p>}
        </div>
        <span className="text-slate-400 text-sm">{open ? '收起' : '編輯'}</span>
      </button>

      {open && (
        <div className="border-t border-slate-100 p-4 space-y-3">
          <PhotoManager photos={f.photos} onChange={(photos) => setF(prev => ({ ...prev, photos }))} locationId={item.id} />
          <div className="grid grid-cols-2"><VideoCoverField item={item} onUpdate={onUpdate} /></div>
          <div className="grid gap-3 md:grid-cols-3">
            {field('中文名稱', '中文版網站顯示', <input value={f.name_zh} onChange={set('name_zh')} className={input} />)}
            {field('英文名稱', '英文版網站顯示', <input value={f.name_en} onChange={set('name_en')} className={input} />)}
            {field('泰文名稱', '「複製泰文」給司機看', <input value={f.name_th} onChange={set('name_th')} className={input} />)}
          </div>
          {/* 每一項左邊中文、右邊英文（英文介面用，沒填就顯示中文） */}
          <div className="grid gap-x-4 gap-y-3 md:grid-cols-2">
            <p className="hidden md:block text-[11px] font-black text-slate-400">中文</p>
            <p className="hidden md:block text-[11px] font-black text-slate-400">English</p>
            {field('介紹', '', <textarea value={f.description_zh} onChange={set('description_zh')} rows={3} className={input} />)}
            {field('Description', '', <textarea value={f.description_en} onChange={set('description_en')} rows={3} className={input} />)}
            {field('主祀神明', '例：梵天（泰文 Phra Phrom）', <input value={f.deity} onChange={set('deity')} className={input} />)}
            {field('Deity', '', <input value={f.deity_en} onChange={set('deity_en')} className={input} />)}
            {field('求什麼', '寫一段文字，換行就分段', <textarea value={f.wishes} onChange={set('wishes')} rows={3} className={input} />)}
            {field('What to pray for', 'a short paragraph', <textarea value={f.wishes_en} onChange={set('wishes_en')} rows={3} className={input} />)}
            {field('怎麼拜', '一行一個步驟，依順序', <textarea value={f.steps} onChange={set('steps')} rows={4} className={input} />)}
            {field('How to pray', 'one step per line', <textarea value={f.steps_en} onChange={set('steps_en')} rows={4} className={input} />)}
            {field('供品', '寫一段文字，換行就分段', <textarea value={f.offerings} onChange={set('offerings')} rows={3} className={input} />)}
            {field('Offerings', 'a short paragraph', <textarea value={f.offerings_en} onChange={set('offerings_en')} rows={3} className={input} />)}
            {field('參拜時間', '選填', <input value={f.hours} onChange={set('hours')} className={input} />)}
            {field('Hours', 'optional', <input value={f.hours_en} onChange={set('hours_en')} className={input} />)}
            {field('注意事項', '選填，一行一項', <textarea value={f.tips} onChange={set('tips')} rows={3} className={input} />)}
            {field('Good to know', 'optional, one per line', <textarea value={f.tips_en} onChange={set('tips_en')} rows={3} className={input} />)}
          </div>
          {field('泰文小知識', '選填，一行一個：泰文 | 念法 | 中文意思 | English meaning', <textarea value={f.thai} onChange={set('thai')} rows={3} className={`${input} font-mono text-xs`} placeholder="ศาลพระพรหม | sǎan phrá-phrom | 四面佛祠 | Erawan Shrine" />)}
          <div className="flex items-center gap-2 pt-1">
            <button onClick={save} disabled={saving} className="flex-1 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-bold rounded-xl py-2.5">
              {saving ? '儲存中...' : '儲存'}
            </button>
            <button onClick={() => { setF(init()); setOpen(false) }} className="px-4 py-2.5 text-sm text-slate-500 hover:text-slate-700">取消</button>
            <a href={`/location/${item.slug ?? item.id}`} target="_blank" rel="noopener noreferrer" className="px-3 py-2.5 text-sm text-indigo-600 hover:text-indigo-500">看網站頁面</a>
            <button
              onClick={() => { if (window.confirm(`確定刪除「${item.name_zh}」？`)) onRemove(item.id) }}
              className="px-3 py-2.5 text-sm text-red-500 hover:text-red-600"
            >刪除</button>
          </div>
        </div>
      )}
    </div>
  )
}

// 一日路線：存在 data/temple-routes.json，站點可以挑廟，也可以挑一般地點（餐廳、咖啡廳、景點）
const emptyRoute = (slug: string): TempleRoute => ({
  slug, title_zh: '', short_zh: '', intro_zh: '', start_zh: '', duration_zh: '', stops: [], tips_zh: [],
  title_en: '', short_en: '', intro_en: '', start_en: '', duration_en: '', tips_en: [],
})

function RouteCard({ route, temples, places, onSave, onDelete }: {
  route: TempleRoute
  temples: Location[]
  places: Location[]
  onSave: (r: TempleRoute) => Promise<string | null>
  onDelete: () => void
}) {
  const [open, setOpen] = useState(route.stops.length === 0)
  const [r, setR] = useState(route)
  const [tipsZh, setTipsZh] = useState(route.tips_zh.join('\n'))
  const [tipsEn, setTipsEn] = useState(route.tips_en.join('\n'))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  type TextKey = 'slug' | 'title_zh' | 'short_zh' | 'intro_zh' | 'start_zh' | 'duration_zh' | 'title_en' | 'short_en' | 'intro_en' | 'start_en' | 'duration_en'
  const set = (k: TextKey) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setR(prev => ({ ...prev, [k]: e.target.value }))
  const setStop = (i: number, patch: Partial<TempleRoute['stops'][number]>) => setR(prev => ({ ...prev, stops: prev.stops.map((s, j) => j === i ? { ...s, ...patch } : s) }))
  const moveStop = (i: number, d: number) => setR(prev => {
    const stops = [...prev.stops]
    const j = i + d
    if (j < 0 || j >= stops.length) return prev
    ;[stops[i], stops[j]] = [stops[j], stops[i]]
    return { ...prev, stops }
  })
  const used = new Set(r.stops.map(s => s.id))
  const nameOf = (id: string) => places.find(t => t.id === id)?.name_zh ?? '（找不到這個地點）'

  async function save() {
    setSaving(true)
    setError('')
    const err = await onSave({ ...r, tips_zh: lines(tipsZh), tips_en: lines(tipsEn) })
    setSaving(false)
    if (err) setError(err)
    else setOpen(false)
  }

  const input = 'w-full border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-slate-400'
  const field = (label: string, hint: string, el: React.ReactNode) => (
    <label className="block">
      <span className="text-xs font-bold text-slate-600">{label}</span>
      {hint && <span className="text-[11px] text-slate-400 ml-2">{hint}</span>}
      <div className="mt-1">{el}</div>
    </label>
  )

  return (
    <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
      <button onClick={() => setOpen(o => !o)} className="w-full flex items-center gap-3 p-3 text-left hover:bg-slate-50">
        <div className="flex-1 min-w-0">
          <p className="font-bold text-slate-800 truncate">{route.title_zh || '新路線（還沒填）'}</p>
          <p className="text-xs text-slate-400 truncate">{route.stops.map(s => nameOf(s.id)).join(' → ') || '還沒有站點'}</p>
        </div>
        <span className="text-slate-400 text-sm">{open ? '收起' : '編輯'}</span>
      </button>

      {open && (
        <div className="border-t border-slate-100 p-4 space-y-4">
          <div className="grid gap-x-4 gap-y-3 md:grid-cols-2">
            <p className="hidden md:block text-[11px] font-black text-slate-400">中文</p>
            <p className="hidden md:block text-[11px] font-black text-slate-400">English</p>
            {field('標題', '路線頁最上面的大標', <input value={r.title_zh} onChange={set('title_zh')} className={input} />)}
            {field('Title', '', <input value={r.title_en} onChange={set('title_en')} className={input} />)}
            {field('短標題', '廟的頁面上「這間廟在路線上」用', <input value={r.short_zh} onChange={set('short_zh')} className={input} />)}
            {field('Short title', '', <input value={r.short_en} onChange={set('short_en')} className={input} />)}
            {field('簡介', '', <textarea value={r.intro_zh} onChange={set('intro_zh')} rows={3} className={input} />)}
            {field('Intro', '', <textarea value={r.intro_en} onChange={set('intro_en')} rows={3} className={input} />)}
            {field('怎麼到起點', '', <textarea value={r.start_zh} onChange={set('start_zh')} rows={2} className={input} />)}
            {field('Getting to the start', '', <textarea value={r.start_en} onChange={set('start_en')} rows={2} className={input} />)}
            {field('所需時間', '', <input value={r.duration_zh} onChange={set('duration_zh')} className={input} />)}
            {field('Duration', '', <input value={r.duration_en} onChange={set('duration_en')} className={input} />)}
            {field('小提醒', '一行一項', <textarea value={tipsZh} onChange={(e) => setTipsZh(e.target.value)} rows={4} className={input} />)}
            {field('Tips', 'one per line', <textarea value={tipsEn} onChange={(e) => setTipsEn(e.target.value)} rows={4} className={input} />)}
          </div>

          <div>
            <p className="text-xs font-bold text-slate-600 mb-2">站點 <span className="text-[11px] font-normal text-slate-400 ml-1">依順序，每站寫怎麼從上一站走過來</span></p>
            <div className="space-y-2">
              {r.stops.map((s, i) => (
                <div key={s.id} className="border border-slate-200 rounded-xl p-3">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="w-6 h-6 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center shrink-0">{i + 1}</span>
                    <p className="flex-1 font-bold text-sm text-slate-800 truncate">{nameOf(s.id)}</p>
                    <button onClick={() => moveStop(i, -1)} disabled={i === 0} className="px-2 py-1 text-xs text-slate-500 hover:text-slate-800 disabled:opacity-30">↑ 上移</button>
                    <button onClick={() => moveStop(i, 1)} disabled={i === r.stops.length - 1} className="px-2 py-1 text-xs text-slate-500 hover:text-slate-800 disabled:opacity-30">↓ 下移</button>
                    <button onClick={() => setR(prev => ({ ...prev, stops: prev.stops.filter((_, j) => j !== i) }))} className="px-2 py-1 text-xs text-red-500 hover:text-red-600">移除</button>
                  </div>
                  <div className="grid gap-2 md:grid-cols-2">
                    <textarea value={s.note_zh} onChange={(e) => setStop(i, { note_zh: e.target.value })} rows={2} placeholder="中文：怎麼走、要準備什麼" className={input} />
                    <textarea value={s.note_en} onChange={(e) => setStop(i, { note_en: e.target.value })} rows={2} placeholder="English note" className={input} />
                  </div>
                </div>
              ))}
            </div>
            <select
              value=""
              onChange={(e) => e.target.value && setR(prev => ({ ...prev, stops: [...prev.stops, { id: e.target.value, note_zh: '', note_en: '' }] }))}
              className="mt-2 border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-slate-400"
            >
              <option value="">＋ 加一站（廟或其他地點）</option>
              <optgroup label="廟">
                {temples.filter(t => !used.has(t.id)).map(t => <option key={t.id} value={t.id}>{t.name_zh}</option>)}
              </optgroup>
              <optgroup label="其他地點">
                {places.filter(t => t.category !== 'temple' && !used.has(t.id)).map(t => <option key={t.id} value={t.id}>{t.name_zh}</option>)}
              </optgroup>
            </select>
          </div>

          {field('網址代號', `網站上是 /guide/${r.slug || '…'}，小寫英文、數字和 -，上線後別再改`, <input value={r.slug} onChange={set('slug')} className={`${input} font-mono`} />)}

          {error && <p className="text-xs font-bold text-red-600">{error}</p>}
          <div className="flex items-center gap-2 pt-1">
            <button onClick={save} disabled={saving} className="flex-1 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-bold rounded-xl py-2.5">
              {saving ? '儲存中...' : '儲存'}
            </button>
            <button onClick={() => { setR(route); setTipsZh(route.tips_zh.join('\n')); setTipsEn(route.tips_en.join('\n')); setError(''); setOpen(false) }} className="px-4 py-2.5 text-sm text-slate-500 hover:text-slate-700">取消</button>
            {route.stops.length > 0 && <a href={`/guide/${route.slug}`} target="_blank" rel="noopener noreferrer" className="px-3 py-2.5 text-sm text-indigo-600 hover:text-indigo-500">看網站頁面</a>}
            <button onClick={() => { if (window.confirm(`確定刪除「${route.title_zh || '這條路線'}」？`)) onDelete() }} className="px-3 py-2.5 text-sm text-red-500 hover:text-red-600">刪除</button>
          </div>
        </div>
      )}
    </div>
  )
}

function RouteEditor({ temples, places }: { temples: Location[]; places: Location[] }) {
  const [saved, setSaved] = useState<TempleRoute[] | null>(null)   // 已存進檔案的
  const [drafts, setDrafts] = useState<TempleRoute[]>([])           // 剛按新增、還沒存的
  const [version, setVersion] = useState(0)  // 存檔後重建卡片，表單回到存好的內容

  useEffect(() => {
    fetch('/api/temple-routes').then(r => r.json()).then(setSaved)
  }, [])

  // 整份存回去，存檔失敗就把錯誤顯示在那張卡片上
  async function persist(next: TempleRoute[]): Promise<string | null> {
    const res = await fetch('/api/temple-routes', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(next) })
    if (!res.ok) return (await res.json()).error ?? '儲存失敗'
    setSaved(next)
    setVersion(v => v + 1)
    return null
  }

  if (!saved) return null
  const all = [...saved, ...drafts]
  return (
    <div className="mb-5">
      <div className="flex items-baseline gap-3 mb-2">
        <p className="text-sm font-bold text-slate-700">一日路線</p>
        <button
          onClick={() => setDrafts([...drafts, emptyRoute(`route-${all.length + 1}`)])}
          className="text-xs font-bold text-indigo-600 hover:text-indigo-500"
        >＋ 新增路線</button>
      </div>
      <div className="space-y-2">
        {saved.map((route, i) => (
          <RouteCard
            key={`${version}-${i}`}
            route={route}
            temples={temples}
            places={places}
            onSave={(r) => persist(saved.map((x, j) => j === i ? r : x))}
            onDelete={() => persist(saved.filter((_, j) => j !== i))}
          />
        ))}
        {drafts.map((route, i) => (
          <RouteCard
            key={`draft-${route.slug}-${i}`}
            route={route}
            temples={temples}
            places={places}
            onSave={async (r) => {
              const err = await persist([...saved, r])
              if (!err) setDrafts(drafts.filter((_, j) => j !== i))
              return err
            }}
            onDelete={() => setDrafts(drafts.filter((_, j) => j !== i))}
          />
        ))}
      </div>
    </div>
  )
}

function TemplePanel({ temples, places, onUpdate, onRemove, onAdded }: {
  temples: Location[]
  places: Location[]   // 全部已上架地點，一日路線挑站用
  onUpdate: (id: string, updates: Partial<Location>) => Promise<unknown> | void
  onRemove: (id: string) => Promise<void>
  onAdded: () => void
}) {
  const [query, setQuery] = useState('')
  const [nameZh, setNameZh] = useState('')
  const [adding, setAdding] = useState(false)
  const [msg, setMsg] = useState('')

  async function add() {
    if (!query.trim()) return
    setAdding(true)
    setMsg('')
    const res = await fetch('/api/temples', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, name_zh: nameZh }) })
    const data = await res.json()
    setAdding(false)
    if (!res.ok) { setMsg(data.error ?? '新增失敗'); return }
    setMsg(`已新增：${data.location.name_en}，請在下面填參拜內容`)
    setQuery(''); setNameZh('')
    onAdded()
  }

  return (
    <div>
      <h1 className="text-xl font-black text-[#0f172a] mb-1">拜拜</h1>
      <p className="text-sm text-slate-500 mb-4">共 {temples.length} 間。改完按「存檔並上傳」才會更新到網站。</p>

      <div className="bg-white rounded-2xl shadow-sm p-4 mb-5">
        <p className="text-sm font-bold text-slate-700 mb-2">新增一間廟</p>
        <div className="flex flex-col md:flex-row gap-2">
          <input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="Google 上的名字（英文或泰文），例：Wat Arun" className="flex-1 border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-slate-400" />
          <input value={nameZh} onChange={(e) => setNameZh(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} placeholder="中文名（選填），例：鄭王廟" className="md:w-48 border border-slate-200 rounded-lg px-3 py-2 text-sm outline-none focus:border-slate-400" />
          <button onClick={add} disabled={adding || !query.trim()} className="shrink-0 py-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-bold rounded-lg px-4">
            {adding ? '搜尋中...' : '新增'}
          </button>
        </div>
        <p className="text-[11px] text-slate-400 mt-1.5">會自動從 Google 抓位置、照片、泰文名和評分，照片會存成網站自己的檔案。</p>
        {msg && <p className="text-xs font-bold text-indigo-600 mt-2">{msg}</p>}
      </div>

      <RouteEditor temples={temples} places={places} />

      <p className="text-sm font-bold text-slate-700 mb-2">廟</p>
      <div className="grid gap-2 xl:grid-cols-2 items-start">
        {temples.map((t) => <TempleCard key={t.id} item={t} onUpdate={onUpdate} onRemove={onRemove} />)}
      </div>
    </div>
  )
}

// 照片在瀏覽器端縮到長邊 1400px 再上傳，手機原圖動輒 5MB 以上
async function resizePhoto(file: File, maxSide = 1400): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image()
      el.onload = () => resolve(el)
      el.onerror = reject
      el.src = url
    })
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.width * scale)
    canvas.height = Math.round(img.height * scale)
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.82)
  } finally {
    URL.revokeObjectURL(url)
  }
}

function DiaryPanel({ onChanged }: { onChanged: () => void }) {
  const today = new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10)  // 曼谷時間
  const [entries, setEntries] = useState<DiaryEntry[]>([])
  const [date, setDate] = useState(today)
  const [text, setText] = useState('')
  const [place, setPlace] = useState('')
  const [photo, setPhoto] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(() => {
    fetch('/api/diary').then(r => r.json()).then(setEntries).catch(() => {})
  }, [])
  useEffect(load, [load])

  async function submit() {
    if (!photo || !text.trim()) { setError('照片和文字都要有'); return }
    setSaving(true)
    setError('')
    const res = await fetch('/api/diary', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date, text, place, photo }),
    })
    setSaving(false)
    if (!res.ok) { setError((await res.json()).error ?? '發佈失敗'); return }
    setText(''); setPlace(''); setPhoto(''); setDate(today)
    onChanged()
    load()
  }

  async function remove(id: string) {
    if (!window.confirm('確定刪除這篇日記？')) return
    await fetch('/api/diary', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
    onChanged()
    load()
  }

  return (
    <div className="max-w-2xl">
      <h1 className="text-xl font-black text-[#0f172a] mb-1">曼谷日記</h1>
      <p className="text-sm text-slate-500 mb-4">一張照片配幾句話。發佈後按「存檔並上傳」才會出現在網站上。</p>

      <div className="bg-white rounded-2xl shadow-sm p-5 space-y-3 mb-6">
        <label className="block">
          {photo ? (
            <img src={photo} alt="" className="w-full aspect-[4/3] object-cover rounded-xl cursor-pointer" />
          ) : (
            <div className="w-full aspect-[4/3] rounded-xl border-2 border-dashed border-slate-200 flex items-center justify-center text-slate-400 text-sm cursor-pointer hover:border-slate-300">
              點這裡選照片
            </div>
          )}
          <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
            const f = e.target.files?.[0]
            if (f) setPhoto(await resizePhoto(f))
          }} />
        </label>
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="今天在曼谷……"
          rows={4}
          className="w-full border border-slate-200 rounded-xl px-3 py-2.5 text-sm outline-none focus:border-slate-400 resize-y"
        />
        <div className="flex gap-3">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="border border-slate-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-slate-400" />
          <input value={place} onChange={(e) => setPlace(e.target.value)} placeholder="地點（選填）" className="flex-1 border border-slate-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-slate-400" />
        </div>
        {error && <p className="text-red-500 text-xs">{error}</p>}
        <button onClick={submit} disabled={saving} className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-sm font-bold rounded-xl py-2.5">
          {saving ? '發佈中...' : '發佈'}
        </button>
      </div>

      <div className="space-y-3">
        {entries.map((e) => (
          <div key={e.id} className="bg-white rounded-2xl shadow-sm p-3 flex gap-3">
            <img src={e.photo} alt="" className="w-24 h-20 object-cover rounded-lg shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-xs text-slate-400 mb-0.5">{e.date}{e.place ? ` · ${e.place}` : ''}</p>
              <p className="text-sm text-slate-700 line-clamp-3 whitespace-pre-line">{e.text}</p>
            </div>
            <button onClick={() => remove(e.id)} className="text-xs text-red-500 hover:text-red-600 self-start shrink-0">刪除</button>
          </div>
        ))}
        {entries.length === 0 && <p className="text-sm text-slate-400">還沒有日記</p>}
      </div>
    </div>
  )
}

// 手動新增或編輯時用：依店名、地址、Google Maps 連結請 AI 寫中英描述
function AiDescribeButton({ form, onResult }: {
  form: { name_en: string; address: string; source_url?: string; category: string }
  onResult: (d: { description_zh: string; description_en?: string }) => void
}) {
  const [busy, setBusy] = useState(false)
  async function run() {
    if (!form.name_en.trim()) { alert('請先填英文店名'); return }
    setBusy(true)
    try {
      const res = await fetch('/api/generate-description', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name_en: form.name_en, address: form.address, source_url: form.source_url, category: form.category }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data.description_zh) onResult(data)
      else alert('生成失敗：' + (data.error ?? `HTTP ${res.status}`))
    } catch (e) {
      alert('生成失敗：' + (e instanceof Error ? e.message : String(e)))
    }
    setBusy(false)
  }
  return (
    <button type="button" onClick={run} disabled={busy}
      className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-600 hover:bg-indigo-100 disabled:opacity-50 transition-colors">
      {busy ? '生成中…' : '✨ AI 生成描述'}
    </button>
  )
}

function AddForm({ onAdded }: { onAdded: () => void }) {
  const empty = {
    name_zh: '', name_en: '', name_th: '', description_zh: '', description_en: '',
    category: 'food' as Category, address: '', address_th: '', lat: 0, lng: 0,
    photosInput: '', source: 'manual' as Source,
    source_url: '', rating: 4, price_range: 2 as 1|2|3|4, tag: 'evergreen' as LocationTag,
    hashtagsInput: '', local_ratio: '' as string, social_embed_url: '', featured: false,
  }
  const [form, setForm] = useState(empty)
  const [saving, setSaving] = useState(false)
  const [importName, setImportName] = useState('')
  const [importUrl, setImportUrl] = useState('')
  const [importing, setImporting] = useState(false)
  const [importError, setImportError] = useState('')

  async function quickImport() {
    if (!importName.trim()) return
    setImporting(true)
    setImportError('')
    try {
      const res = await fetch('/api/quickimport', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: importName.trim(), mapsUrl: importUrl.trim() || undefined, category: form.category }),
      })
      if (!res.ok) { setImportError('找不到這個地點，請確認名稱後重試'); return }
      const data = await res.json()
      setForm(f => ({
        ...f,
        name_en: data.name_en ?? f.name_en,
        name_zh: data.name_zh ?? f.name_zh,
        description_zh: data.description_zh ?? f.description_zh,
        description_en: data.description_en ?? f.description_en,
        category: data.category ?? f.category,
        address: data.address ?? f.address,
        lat: data.lat ?? f.lat,
        lng: data.lng ?? f.lng,
        rating: data.rating ?? f.rating,
        photosInput: (data.photos ?? []).join(', '),
        hashtagsInput: (data.hashtags ?? []).join(', '),
        source: 'googlemaps',
        source_url: importUrl.trim() || f.source_url,
      }))
      setImportName('')
      setImportUrl('')
    } catch {
      setImportError('匯入失敗，請稍後再試')
    } finally {
      setImporting(false)
    }
  }

  function field(key: keyof typeof form) {
    return (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
      const val = e.target.type === 'checkbox'
        ? (e.target as HTMLInputElement).checked
        : e.target.type === 'number' ? Number(e.target.value) : e.target.value
      setForm((f) => ({ ...f, [key]: val }))
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    const { photosInput, hashtagsInput, local_ratio, social_embed_url, tag, ...rest } = form
    const payload = {
      ...rest,
      tag,
      action: 'add',
      photos: photosInput ? photosInput.split(',').map((s) => s.trim()).filter(Boolean) : [],
      hashtags: hashtagsInput ? hashtagsInput.split(',').map((s) => s.trim()).filter(Boolean) : [],
      local_ratio: local_ratio !== '' ? Number(local_ratio) : undefined,
      social_embed_url: social_embed_url || undefined,
    }
    await fetch('/api/locations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })
    setForm(empty)
    setSaving(false)
    onAdded()
  }

  const inp = 'w-full border border-gray-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-indigo-400'
  const label = 'block text-xs font-semibold text-gray-500 mb-1'

  return (
    <form onSubmit={submit} className="bg-white rounded-2xl p-6 max-w-2xl">
      <h2 className="text-lg font-black text-[#0f172a] mb-4">新增地點</h2>

      {/* ── QUICK IMPORT ── */}
      <div className="mb-6 bg-indigo-50 border border-indigo-100 rounded-2xl p-4">
        <p className="text-xs font-black text-indigo-600 uppercase tracking-wide mb-3">⚡ 快速匯入</p>
        <div className="flex gap-2 mb-2">
          <input
            type="text"
            value={importName}
            onChange={e => setImportName(e.target.value)}
            placeholder="店名（英文或泰文）"
            className="flex-1 border border-indigo-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-indigo-400 bg-white"
            onKeyDown={e => e.key === 'Enter' && (e.preventDefault(), quickImport())}
          />
          <button
            type="button"
            onClick={quickImport}
            disabled={importing || !importName.trim()}
            className="shrink-0 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white text-xs font-bold px-4 py-2 rounded-xl transition-colors flex items-center gap-1.5"
          >
            {importing
              ? <><svg className="w-3.5 h-3.5 animate-spin" fill="none" viewBox="0 0 24 24"><circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/><path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/></svg>匯入中…</>
              : '自動填入'}
          </button>
        </div>
        <input
          type="text"
          value={importUrl}
          onChange={e => setImportUrl(e.target.value)}
          placeholder="Google Maps URL（選填，提高比對準確度）"
          className="w-full border border-indigo-200 rounded-xl px-3 py-2 text-sm outline-none focus:border-indigo-400 bg-white"
        />
        {importError && <p className="text-xs text-red-500 mt-2">{importError}</p>}
        <p className="text-[10px] text-indigo-400 mt-2">自動查詢地址、座標、評分、照片，並用 AI 生成中英文介紹</p>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div><label className={label}>中文名稱</label><input className={inp} value={form.name_zh} onChange={field('name_zh')} required /></div>
        <div><label className={label}>English Name</label><input className={inp} value={form.name_en} onChange={field('name_en')} required /></div>
        <label className="col-span-2 flex items-center gap-2 text-sm font-bold text-amber-700 bg-amber-50 rounded-xl px-3 py-2 cursor-pointer">
          <input type="checkbox" checked={form.featured} onChange={e => setForm(f => ({ ...f, featured: e.target.checked }))} />
          ★ 曼谷人帶你去（放在首頁最上面）
        </label>
        <div className="col-span-2"><label className={label}>泰文店名 ชื่อร้าน（複製給計程車用）</label><input className={inp} value={form.name_th} onChange={field('name_th')} placeholder="เช่น ร้านอาหาร..." /></div>
        <div className="col-span-2">
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-semibold text-gray-500">中文描述</label>
            <AiDescribeButton form={form} onResult={d => setForm(f => ({ ...f, description_zh: d.description_zh, description_en: d.description_en || f.description_en }))} />
          </div>
          <textarea className={inp} rows={2} value={form.description_zh} onChange={field('description_zh')} placeholder="留空也可以，儲存時會自動請 AI 寫" />
        </div>
        <div className="col-span-2"><label className={label}>English Description</label><textarea className={inp} rows={2} value={form.description_en} onChange={field('description_en')} /></div>
        <div>
          <label className={label}>分類</label>
          <select className={inp} value={form.category} onChange={field('category')}>
            {(['food','cafe','shopping','nightlife','hotel','attraction','temple'] as Category[]).map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
        <div>
          <label className={label}>來源</label>
          <select className={inp} value={form.source} onChange={field('source')}>
            {(['manual','pantip','wongnai','googlemaps','tiktok','instagram'] as Source[]).map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div className="col-span-2"><label className={label}>地址（英文）</label><input className={inp} value={form.address} onChange={field('address')} /></div>
        <div className="col-span-2"><label className={label}>泰文地址 ที่อยู่（選填）</label><input className={inp} value={form.address_th} onChange={field('address_th')} placeholder="ที่อยู่ภาษาไทย..." /></div>
        <div><label className={label}>緯度 (lat)</label><input type="number" step="any" className={inp} value={form.lat} onChange={field('lat')} /></div>
        <div><label className={label}>經度 (lng)</label><input type="number" step="any" className={inp} value={form.lng} onChange={field('lng')} /></div>
        <div className="col-span-2"><label className={label}>照片 URLs（逗號分隔）</label><input className={inp} value={form.photosInput} onChange={field('photosInput')} placeholder="https://..." /></div>
        <div><label className={label}>評分 (0-5)</label><input type="number" min="0" max="5" step="0.1" className={inp} value={form.rating} onChange={field('rating')} /></div>
        <div>
          <label className={label}>價位</label>
          <select className={inp} value={form.price_range} onChange={field('price_range')}>
            {[1,2,3,4].map(n => <option key={n} value={n}>{'$'.repeat(n)}</option>)}
          </select>
        </div>
        <div><label className={label}>Source URL</label><input className={inp} value={form.source_url} onChange={field('source_url')} /></div>
        <div><label className={label}>在地客比例 % (0–100)</label><input type="number" min="0" max="100" className={inp} value={form.local_ratio} onChange={field('local_ratio')} placeholder="例：80 代表八成是泰國人" /></div>
        <div className="col-span-2"><label className={label}>泰文 Hashtags（逗號分隔）</label><input className={inp} value={form.hashtagsInput} onChange={field('hashtagsInput')} placeholder="คาเฟ่เปิดใหม่, บรรยากาศดี" /></div>
        <div className="col-span-2"><label className={label}>社群貼文 URL（TikTok / Instagram，選填）</label><input className={inp} value={form.social_embed_url} onChange={field('social_embed_url')} placeholder="https://www.tiktok.com/@.../video/... 或 https://www.instagram.com/p/..." /></div>
        <div>
          <label className={label}>標籤分類</label>
          <select className={inp} value={form.tag} onChange={field('tag')}>
            {TAG_OPTIONS.map(t => <option key={t.value} value={t.value}>{t.emoji} {t.zh} — {t.hint}</option>)}
          </select>
        </div>
      </div>
      <button type="submit" disabled={saving} className="mt-6 bg-[#0f172a] text-white rounded-xl px-6 py-3 text-sm font-bold disabled:opacity-50">
        {saving ? '儲存中...' : '新增地點'}
      </button>
    </form>
  )
}

// ---- MAIN ADMIN PANEL ----
export function AdminPanel() {
  const [authed, setAuthed] = useState(false)
  const [tab, setTab] = useState<Tab>('pending')
  const [pending, setPending] = useState<PendingLocation[]>([])
  const [approved, setApproved] = useState<Location[]>([])
  const [scraperStatus, setScraperStatus] = useState<string>('就緒')
  const [scraperRunning, setScraperRunning] = useState(false)
  const [customKeywords, setCustomKeywords] = useState('')
  const [deployStatus, setDeployStatus] = useState<string>('')
  const [deploying, setDeploying] = useState(false)
  const [approvedSearch, setApprovedSearch] = useState('')
  const [approvedView, setApprovedView] = useState<'all' | 'weekly' | 'visited'>('all')
  const [pendingSourceFilter, setPendingSourceFilter] = useState<string>('all')
  const [pendingAreaFilter, setPendingAreaFilter] = useState<string>('all')
  const [hasUnsaved, setHasUnsaved] = useState(false)
  const [batchRunning, setBatchRunning] = useState(false)
  const [batchMsg, setBatchMsg] = useState('')

  useEffect(() => {
    if (sessionStorage.getItem('admin_authed') === '1') setAuthed(true)
  }, [])

  const loadData = useCallback(async () => {
    const [p, a] = await Promise.all([
      fetch('/api/pending').then((r) => r.json()),
      fetch('/api/locations').then((r) => r.json()),
    ])
    setPending(p)
    setApproved(a)
  }, [])

  // 正式站後台（手機也能用）：每次儲存直接存到 GitHub，按「存檔並上傳」才部署
  const isVercel = typeof window !== 'undefined' && !['localhost', '127.0.0.1'].includes(window.location.hostname)

  useEffect(() => {
    if (!authed) return
    if (isVercel) {
      loadData()
      fetch('/api/deploy').then(r => r.json()).then(d => { if (d.drafts) setHasUnsaved(true) }).catch(() => {})
    } else {
      // 本機後台先把正式站後台改過的資料拉下來
      setDeployStatus('同步正式站的修改中...')
      fetch('/api/sync', { method: 'POST' }).then(r => r.json())
        .then(d => setDeployStatus(d.ok ? (d.updated ? '✓ 已同步正式站後台的修改' : '') : `同步失敗：${String(d.error).slice(0, 60)}`))
        .catch(() => setDeployStatus(''))
        .finally(loadData)
    }
  }, [authed, loadData, isVercel])

  async function handleApprove(id: string, category?: Category, tag?: LocationTag) {
    await fetch('/api/locations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'approve', id, ...(category ? { category } : {}), ...(tag ? { tag } : {}) }),
    })
    setHasUnsaved(true)
    loadData()
  }

  function handleUpdatePending(id: string, updates: Partial<PendingLocation>) {
    setPending(prev => prev.map(p => p.id === id ? { ...p, ...updates } : p))
  }

  async function handleReject(id: string) {
    await fetch('/api/pending', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
    loadData()
  }

  async function handleRejectAll() {
    if (!confirm(`確定要駁回全部 ${pending.length} 筆待審核地點嗎？`)) return
    await fetch('/api/pending', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ all: true }) })
    loadData()
  }

  async function handleRemove(id: string) {
    await fetch('/api/locations', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) })
    setHasUnsaved(true)
    loadData()
  }

  // 批次：對所有「缺描述」的待審店家 AI 生成中英描述並存回。
  // 3 筆並行加速；寫回 pending.json 用 promise chain 序列化避免競態。可中斷續跑（已生成的會跳過）。
  async function batchGenerate() {
    setBatchRunning(true)
    try {
      const list: PendingLocation[] = await fetch('/api/pending').then(r => r.json())
      const todo = list.filter(p => !p.description_zh || p.description_zh.trim().length < 20)
      if (todo.length === 0) { setBatchMsg('沒有需要生成的店家（都已有描述）'); setBatchRunning(false); return }
      let done = 0, ok = 0, fail = 0
      let saveChain: Promise<unknown> = Promise.resolve()
      const genOne = async (item: PendingLocation) => {
        try {
          const res = await fetch('/api/generate-description', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name_en: item.name_en, address: item.address, source_url: item.source_url, category: item.category, evidence: item.evidence }),
          })
          const data = await res.json()
          if (res.ok && data.description_zh) {
            const updates: Partial<PendingLocation> = { description_zh: data.description_zh, description_en: data.description_en }
            // 找熱點抓到的店，標籤已依出處判定（新開幕/話題爆紅），不要被 AI 的猜測蓋掉
            if (data.tag && !item.evidence?.length) updates.tag = data.tag
            if (Array.isArray(data.highlights)) updates.highlights = data.highlights
            saveChain = saveChain.then(() => fetch('/api/pending', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: item.id, ...updates }),
            }))
            await saveChain
            ok++
          } else { fail++ }
        } catch { fail++ }
        done++
        setBatchMsg(`AI 生成中 ${done}/${todo.length}（成功 ${ok}、失敗 ${fail}）`)
      }
      let idx = 0
      const worker = async () => { while (idx < todo.length) await genOne(todo[idx++]) }
      await Promise.all(Array.from({ length: 3 }, worker))
      setBatchMsg(`完成：成功 ${ok}、失敗 ${fail}${fail ? '（失敗的可再按一次續跑）' : ''}。請檢查後按「一鍵全部上架」`)
      loadData()
    } finally {
      setBatchRunning(false)
    }
  }

  // 批次：用 AI 重挑全部已上架店家的 highlight，修掉從評論硬抓的廢話（haiku 快又便宜）
  async function batchFixHighlights() {
    const list: Location[] = await fetch('/api/locations').then(r => r.json())
    if (list.length === 0) return
    if (!confirm(`要用 AI 重新整理全部 ${list.length} 筆已上架店家的 highlight 嗎？（修掉不相關的廢話標籤）`)) return
    setBatchRunning(true)
    try {
      let done = 0, ok = 0, fail = 0
      let saveChain: Promise<unknown> = Promise.resolve()
      const fixOne = async (loc: Location) => {
        try {
          const res = await fetch('/api/suggest-highlights', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name_en: loc.name_en, description_zh: loc.description_zh, description_en: loc.description_en, category: loc.category }),
          })
          const data = await res.json()
          if (res.ok && Array.isArray(data.highlights)) {
            saveChain = saveChain.then(() => fetch('/api/locations', {
              method: 'PATCH',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: loc.id, highlights: data.highlights }),
            }))
            await saveChain
            ok++
          } else { fail++ }
        } catch { fail++ }
        done++
        setBatchMsg(`整理 highlight ${done}/${list.length}（成功 ${ok}、失敗 ${fail}）`)
      }
      let idx = 0
      const worker = async () => { while (idx < list.length) await fixOne(list[idx++]) }
      await Promise.all(Array.from({ length: 4 }, worker))
      setHasUnsaved(true)
      setBatchMsg(`highlight 整理完成：成功 ${ok}、失敗 ${fail}。記得按「存檔並上傳」`)
      loadData()
    } finally {
      setBatchRunning(false)
    }
  }

  // 一鍵把全部待審上架（你檢查後再按）
  async function bulkApprove() {
    const list: PendingLocation[] = await fetch('/api/pending').then(r => r.json())
    if (list.length === 0) return
    if (!confirm(`確定一鍵上架全部 ${list.length} 筆待審店家嗎？`)) return
    // 畫面上選的標籤一起帶上（保險：萬一還沒存回伺服器）
    const picked = new Map(pending.map(p => [p.id, p.tag]))
    setBatchRunning(true)
    try {
      for (let i = 0; i < list.length; i++) {
        setBatchMsg(`上架中 ${i + 1}/${list.length}`)
        await fetch('/api/locations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'approve', id: list[i].id, ...(picked.get(list[i].id) ? { tag: picked.get(list[i].id) } : {}) }),
        })
      }
      setHasUnsaved(true)
      setBatchMsg(`已上架 ${list.length} 筆，記得按「存檔並上傳」推上線`)
      loadData()
    } finally {
      setBatchRunning(false)
    }
  }

  // 存檔一筆接一筆送：每次都是「讀整份、改一筆、寫回去」，同時送兩筆後面的會蓋掉前面的
  const saveQueue = useRef<Promise<unknown>>(Promise.resolve())
  function handleUpdate(id: string, updates: Partial<Location>): Promise<boolean> {
    setApproved(prev => prev.map(l => l.id === id ? { ...l, ...updates } : l))
    const job = saveQueue.current.then(async () => {
      try {
        const res = await fetch('/api/locations', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ...updates }) })
        if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? `HTTP ${res.status}`)
        setHasUnsaved(true)
        return true
      } catch (e) {
        setDeployStatus(`儲存失敗，請再試一次：${(e instanceof Error ? e.message : String(e)).slice(0, 60)}`)
        return false
      }
    })
    saveQueue.current = job
    // 後面還有排隊的就先不重抓，免得畫面閃回舊值
    job.then(() => { if (saveQueue.current === job) loadData() })
    return job
  }

  async function runScraper(mode: 'trending' | 'stock' = 'trending') {
    setScraperRunning(true)
    const keywords = customKeywords.split('\n').map(s => s.trim()).filter(Boolean)
    setScraperStatus(
      keywords.length ? `搜尋「${keywords[0]}」等 ${keywords.length} 個關鍵字...`
        : mode === 'stock' ? 'Google 地圖補庫存中...'
        : '找近一個月的熱點中（約 2–3 分鐘）...'
    )
    try {
      const res = await fetch('/api/scraper', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customKeywords: keywords.length ? keywords : [], mode }),
      })
      const data = await res.json()
      setScraperStatus(data.ok === false ? `執行失敗：${data.error ?? res.status}` : `完成 — 新增 ${data.added ?? 0} 筆`)
      loadData()
    } catch {
      setScraperStatus('執行失敗')
    } finally {
      setScraperRunning(false)
    }
  }

  // IG 同步：讀 IG 最新貼文，把地點掛到網站並放進「曼谷人帶你去」（正式站每天也會自動跑一次）
  const [igRunning, setIgRunning] = useState(false)
  const [igStatus, setIgStatus] = useState('')
  const [igLogOpen, setIgLogOpen] = useState(false)
  const [igLog, setIgLog] = useState<{ code: string; status: string; name?: string; title?: string; note?: string; posted?: string }[]>([])
  const loadIgLog = useCallback(() => {
    fetch('/api/ig-sync?log=1').then(r => r.json()).then(d => setIgLog((d.items ?? []).slice(0, 6))).catch(() => {})
  }, [])
  useEffect(() => { if (authed) loadIgLog() }, [authed, loadIgLog])
  // 本機才有：從剪輯台匯出的封面自動配給「帶你去」裡還沒有封面的店
  const [coverRunning, setCoverRunning] = useState(false)
  async function importCovers(silent = false) {
    setCoverRunning(true)
    if (!silent) setIgStatus('從剪輯台找封面中...')
    try {
      const res = await fetch('/api/editor-covers', { method: 'POST' })
      const data = await res.json()
      if (!res.ok || data.error) throw new Error(data.error ?? `HTTP ${res.status}`)
      if (data.imported.length) {
        setIgStatus(`已從剪輯台帶入封面：${data.imported.map((r: { name: string }) => r.name).join('、')}。記得按「存檔並上傳」`)
        setHasUnsaved(true)
        loadData()
      } else if (!silent) {
        setIgStatus(data.targets ? `有 ${data.targets} 間缺封面，剪輯台裡沒找到對得上的影片` : '「帶你去」的店都有封面了')
      }
    } catch (e) {
      if (!silent) setIgStatus('帶入封面失敗：' + (e instanceof Error ? e.message : String(e)))
    } finally {
      setCoverRunning(false)
    }
  }

  async function syncIg() {
    setIgRunning(true)
    setIgStatus('讀取 IG 最新貼文中（約 1 分鐘）...')
    try {
      const res = await fetch('/api/ig-sync', { method: 'POST' })
      const data = await res.json()
      if (!res.ok || data.error) throw new Error(data.error ?? `HTTP ${res.status}`)
      if (!data.processed) setIgStatus(`沒有新貼文（看了最近 ${data.checked} 篇）`)
      else {
        setIgStatus(`處理 ${data.processed} 篇，更新 ${data.changed} 間店` + (data.deployed ? '，網站 2～3 分鐘後更新' : data.changed && !isVercel ? '，記得按「存檔並上傳」' : ''))
        if (data.changed && !isVercel) setHasUnsaved(true)
      }
      loadData()
      loadIgLog()
      // 本機同步完順便找剪輯台的封面（新掛上的影片通常剛從剪輯台匯出）
      if (!isVercel && data.changed) await importCovers(true)
    } catch (e) {
      setIgStatus('同步失敗：' + (e instanceof Error ? e.message : String(e)))
    } finally {
      setIgRunning(false)
    }
  }

  async function deploy() {
    setDeploying(true)
    setDeployStatus('上傳中...')
    try {
      await saveQueue.current // 剛打完就按上傳時，先等那一筆存好
      const res = await fetch('/api/deploy', { method: 'POST' })
      const data = await res.json()
      if (data.ok) {
        setDeployStatus(isVercel ? '✓ 已送出，約 2～3 分鐘後網站更新' : '✓ 已推送到 Vercel')
        setHasUnsaved(false)
      } else {
        setDeployStatus(`失敗：${data.error?.slice(0, 60)}`)
      }
    } catch {
      setDeployStatus('連線失敗')
    } finally {
      setDeploying(false)
    }
  }

  // 重複偵測：用 place_id 或正規化店名比對已上架地點
  const pid = (url?: string) =>
    url?.match(/place_id:([^&\s]+)/)?.[1] ?? url?.match(/query_place_id=([^&\s]+)/)?.[1] ?? null
  const approvedKeys = new Set<string>()
  for (const a of approved) {
    const k = pid(a.source_url); if (k) approvedKeys.add('p:' + k)
    if (a.name_en) approvedKeys.add('n:' + a.name_en.trim().toLowerCase())
  }
  const isDup = (item: PendingLocation) => {
    const k = pid(item.source_url)
    if (k && approvedKeys.has('p:' + k)) return true
    return Boolean(item.name_en) && approvedKeys.has('n:' + item.name_en.trim().toLowerCase())
  }


  if (!authed) return <AuthOverlay onAuth={() => setAuthed(true)} />

  const navLink = (t: Tab, label: string, count?: number) => (
    <button
      key={t}
      onClick={() => setTab(t)}
      className={`flex items-center gap-2 w-full px-4 py-2.5 text-sm rounded-lg transition-colors ${
        tab === t ? 'bg-white/10 text-white font-bold' : 'text-slate-400 hover:text-white hover:bg-white/5'
      }`}
    >
      {label}
      {count !== undefined && count > 0 && (
        <span className="ml-auto bg-red-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full">{count}</span>
      )}
    </button>
  )

  return (
    <div className="flex md:h-screen min-h-screen bg-slate-100 flex-col md:overflow-hidden">
      <div className="flex flex-1 flex-col md:flex-row md:overflow-hidden">
      {/* SIDEBAR */}
      <div className="w-full md:w-56 bg-[#0f172a] flex flex-col shrink-0 md:overflow-y-auto">
        <div className="px-5 py-4 md:py-6 border-b border-white/10">
          <div className="text-white font-black text-sm tracking-wide">BKK LOCAL</div>
          <div className="text-slate-500 text-xs mt-0.5">曼谷人 管理後台</div>
        </div>
        <nav className="flex md:flex-col md:flex-1 gap-1 p-2 md:p-3 overflow-x-auto md:space-y-1 [&>button]:whitespace-nowrap [&>button]:w-auto md:[&>button]:w-full">
          {navLink('pending', '待審核地點', pending.length)}
          {navLink('approved', '已上架地點')}
          {navLink('temple', '拜拜', approved.filter(l => l.category === 'temple' && !l.temple?.deity_zh).length)}
          {navLink('add', '手動新增')}
          {navLink('diary', '曼谷日記')}
        </nav>
        <div className="p-4 border-t border-white/10">
          {!isVercel && <>
          <p className="text-slate-400 text-[10px] font-semibold mb-1.5 uppercase tracking-wide">自訂關鍵字（每行一個）</p>
          <textarea
            value={customKeywords}
            onChange={(e) => setCustomKeywords(e.target.value)}
            placeholder={'例：\nThonglor new restaurant 2025\nAri café brunch:cafe\nSukhumvit rooftop bar:nightlife\n（冒號後可指定分類）'}
            rows={3}
            className="w-full bg-white/5 border border-white/10 rounded-lg px-2.5 py-2 text-[11px] text-slate-300 placeholder-slate-600 resize-none outline-none focus:border-white/20 mb-2"
          />
          <button
            onClick={() => runScraper('trending')}
            disabled={scraperRunning}
            className="w-full bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white text-xs font-bold rounded-xl py-2.5 flex items-center justify-center gap-2"
          >
            <svg className={`w-3.5 h-3.5 ${scraperRunning ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
              <polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-4.5"/>
            </svg>
            {scraperRunning ? '執行中...' : customKeywords.trim() ? '用關鍵字搜尋 Google' : '🔥 找近期熱點'}
          </button>
          {!customKeywords.trim() && (
            <button
              onClick={() => runScraper('stock')}
              disabled={scraperRunning}
              title="用泰文關鍵字在 Google 地圖找泰國人常去的店（美食、咖啡廳、酒吧），不含觀光客取向的地方"
              className="mt-1.5 w-full bg-white/5 hover:bg-white/10 disabled:opacity-50 text-slate-300 text-[11px] font-bold rounded-xl py-2"
            >
              補庫存（泰文關鍵字找在地店）
            </button>
          )}
          <p className="text-slate-500 text-[10px] text-center mt-1.5">{scraperStatus}</p>
          </>}
          {isVercel && <p className="text-slate-500 text-[10px] text-center">找熱點、補庫存要在電腦上的後台跑</p>}
          <button
            onClick={syncIg}
            disabled={igRunning}
            title="讀 IG 最新貼文，文案裡的地點自動掛上影片、放進「曼谷人帶你去」。正式站每小時也會自動跑一次。"
            className="mt-3 w-full bg-pink-600 hover:bg-pink-500 disabled:opacity-50 text-white text-xs font-bold rounded-xl py-2.5"
          >
            {igRunning ? '同步中...' : '同步 IG 貼文'}
          </button>
          {!isVercel && (
            <button
              onClick={() => importCovers()}
              disabled={coverRunning || igRunning}
              title="剪輯台匯出影片時會產生封面圖，這裡自動配給「曼谷人帶你去」裡還沒有封面的店"
              className="mt-1.5 w-full bg-white/5 hover:bg-white/10 disabled:opacity-50 text-slate-300 text-[11px] font-bold rounded-xl py-2"
            >
              {coverRunning ? '找封面中...' : '從剪輯台帶入封面'}
            </button>
          )}
          {igStatus && <p className="text-slate-500 text-[10px] text-center mt-1.5">{igStatus}</p>}
          {igLog.length > 0 && (
            <div className="mt-1.5">
              <button onClick={() => setIgLogOpen(o => !o)} className="w-full text-[10px] text-slate-500 hover:text-slate-300 text-center">
                處理紀錄（{igLog.length}）{igLogOpen ? '▴' : '▾'}
              </button>
              {igLogOpen && (
                <ul className="mt-1 max-h-32 overflow-y-auto space-y-0.5">
                  {igLog.map(e => (
                    <li key={e.code} title={e.note ?? ''} className="text-[10px] leading-snug text-slate-400 truncate">
                      <a href={`https://www.instagram.com/p/${e.code}/`} target="_blank" rel="noopener" className="hover:text-white">
                        <span className={e.status === 'linked' || e.status === 'created' ? 'text-emerald-400' : e.status === 'pending' ? 'text-amber-400' : e.status === 'error' ? 'text-red-400' : 'text-slate-500'}>
                          {{ linked: '已連動', created: '新上架', pending: '待審', skipped: '略過', error: '失敗' }[e.status] ?? e.status}
                        </span>
                        {' '}{e.name || e.title}
                      </a>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {hasUnsaved && !deploying && (
            <p className="text-amber-400 text-[10px] text-center mt-3 font-bold flex items-center justify-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              有變更未上傳，記得按下方按鈕
            </p>
          )}
          <button
            onClick={deploy}
            disabled={deploying}
            className={`mt-2 w-full disabled:opacity-50 text-white text-xs font-bold rounded-xl py-2.5 flex items-center justify-center gap-2 transition-colors ${
              hasUnsaved ? 'bg-amber-500 hover:bg-amber-400 ring-2 ring-amber-300/50 animate-pulse' : 'bg-emerald-600 hover:bg-emerald-500'
            }`}
          >
            <svg className={`w-3.5 h-3.5 ${deploying ? 'animate-pulse' : ''}`} fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
              <polyline points="16 16 12 12 8 16"/><line x1="12" y1="12" x2="12" y2="21"/>
              <path d="M20.39 18.39A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.3"/>
            </svg>
            {deploying ? '上傳中...' : hasUnsaved ? '⬆ 存檔並上傳（有變更）' : '存檔並上傳'}
          </button>
          {deployStatus && <p className="text-slate-500 text-[10px] text-center mt-1.5">{deployStatus}</p>}
        </div>
      </div>

      {/* MAIN */}
      <div className="flex-1 p-3 md:p-6 md:overflow-y-auto min-w-0">
        {/* STATS */}
        <div className="hidden md:grid grid-cols-3 gap-4 mb-6">
          {[
            { label: '待審核', value: pending.length, color: 'text-amber-600' },
            { label: '已上架', value: approved.length, color: 'text-green-600' },
            { label: '總計', value: pending.length + approved.length, color: 'text-slate-700' },
          ].map(({ label, value, color }) => (
            <div key={label} className="bg-white rounded-2xl p-4 shadow-sm">
              <div className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-1">{label}</div>
              <div className={`text-3xl font-black ${color}`}>{value}</div>
            </div>
          ))}
        </div>

        {tab === 'pending' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between mb-2">
              <h1 className="text-xl font-black text-[#0f172a]">待審核地點</h1>
              {pending.length > 0 && (
                <div className="flex gap-2">
                  <button
                    onClick={batchGenerate}
                    disabled={batchRunning}
                    className="text-xs font-bold px-4 py-2 rounded-xl bg-indigo-600 text-white hover:bg-indigo-500 disabled:opacity-50 transition-colors"
                  >
                    {batchRunning ? '處理中…' : '🤖 AI 自動生成全部描述'}
                  </button>
                  <button
                    onClick={bulkApprove}
                    disabled={batchRunning}
                    className="text-xs font-bold px-4 py-2 rounded-xl bg-green-600 text-white hover:bg-green-500 disabled:opacity-50 transition-colors"
                  >
                    ⬆ 一鍵全部上架
                  </button>
                  <button
                    onClick={handleRejectAll}
                    disabled={batchRunning}
                    className="text-xs font-bold px-4 py-2 rounded-xl bg-red-50 text-red-600 hover:bg-red-100 disabled:opacity-50 transition-colors"
                  >
                    全部駁回
                  </button>
                </div>
              )}
            </div>
            {batchMsg && (
              <p className="text-xs font-semibold text-indigo-600 bg-indigo-50 rounded-lg px-3 py-2 -mt-1">{batchMsg}</p>
            )}

            {/* Source + Area filters */}
            {pending.length > 0 && (() => {
              const areas = Array.from(new Set(pending.map(p => (p as PendingLocation & { area?: string }).area).filter(Boolean))).sort()
              // 被越多來源提到的排越前面，先審最有把握的
              const filtered = pending.filter(p =>
                (pendingSourceFilter === 'all' || p.source === pendingSourceFilter) &&
                (pendingAreaFilter === 'all' || (p as PendingLocation & { area?: string }).area === pendingAreaFilter)
              ).sort((a, b) => (b.mentions ?? 0) - (a.mentions ?? 0))
              return (
                <>
                  <div className="flex gap-2 flex-wrap mb-1">
                    {(['all', ...Array.from(new Set(pending.map(p => p.source)))]).map((src) => (
                      <button key={src} onClick={() => setPendingSourceFilter(src)}
                        className={`text-[11px] font-bold px-3 py-1 rounded-full transition-colors ${pendingSourceFilter === src ? 'bg-[#0f172a] text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>
                        {src === 'all' ? `全部 (${pending.length})` : `${SOURCE_LABEL[src as Source] ?? src} (${pending.filter(p => p.source === src).length})`}
                      </button>
                    ))}
                  </div>
                  {areas.length > 0 && (
                    <div className="flex gap-1.5 flex-wrap mb-2">
                      {(['all', ...areas]).map((a) => (
                        <button key={a} onClick={() => setPendingAreaFilter(a as string)}
                          className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full transition-colors ${pendingAreaFilter === a ? 'bg-indigo-600 text-white' : 'bg-indigo-50 text-indigo-500 hover:bg-indigo-100'}`}>
                          {a === 'all' ? '所有區域' : a as string}
                        </button>
                      ))}
                    </div>
                  )}
                  {filtered.length === 0 && <p className="text-gray-400 text-sm py-8 text-center">沒有符合條件的地點</p>}
                  {filtered.map((item) => (
                    <PendingCard key={item.id} item={item} onApprove={handleApprove} onReject={handleReject} onUpdate={handleUpdatePending} isDuplicate={isDup(item)} />
                  ))}
                </>
              )
            })()}
            {pending.length === 0 && <p className="text-gray-400 text-sm py-12 text-center">沒有待審核的地點</p>}
          </div>
        )}

        {tab === 'approved' && (
          <div>
            <div className="flex items-center gap-3 mb-4">
              <h1 className="text-xl font-black text-[#0f172a]">已上架地點</h1>
              <div className="flex-1 relative">
                <svg className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-gray-400" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                  <circle cx="11" cy="11" r="7"/><line x1="16.5" y1="16.5" x2="22" y2="22"/>
                </svg>
                <input
                  value={approvedSearch}
                  onChange={(e) => setApprovedSearch(e.target.value)}
                  placeholder="搜尋地點名稱..."
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-gray-200 rounded-xl outline-none focus:border-indigo-400"
                />
              </div>
              {approved.length > 0 && (
                <button
                  onClick={batchFixHighlights}
                  disabled={batchRunning}
                  className="shrink-0 text-xs font-bold px-4 py-2 rounded-xl bg-amber-500 text-white hover:bg-amber-400 disabled:opacity-50 transition-colors"
                >
                  {batchRunning ? '處理中…' : '✨ AI 整理全部 highlight'}
                </button>
              )}
            </div>
            {batchMsg && (
              <p className="text-xs font-semibold text-amber-700 bg-amber-50 rounded-lg px-3 py-2 mb-3">{batchMsg}</p>
            )}
            {/* 每週維護：勾本週 6 個＋寫入選理由；這裡切到「本週」只看已勾的 */}
            <div className="flex items-center gap-1.5 mb-3 flex-wrap">
              {([
                ['all', '全部'],
                ['weekly', `本週 ${approved.filter(l => isWeekly(l)).length}/6 上首頁（已勾 ${approved.filter(l => l.weekly_pick).length}）`],
                ['visited', `拍過／去過 ${approved.filter(l => visitStatus(l) !== 'collected').length}`],
              ] as const).map(([v, label]) => (
                <button key={v} onClick={() => setApprovedView(v)}
                  className={`text-[11px] font-bold px-3 py-1 rounded-full transition-colors ${approvedView === v ? 'bg-[#0f172a] text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}>
                  {label}
                </button>
              ))}
              {approved.filter(l => isWeekly(l)).length > 6 && <span className="text-[11px] font-bold text-rose-600">超過 6 個，首頁只放最新勾的 6 個</span>}
            </div>
            <div className="space-y-2">
              {approved.length === 0 && <p className="text-gray-400 text-sm py-12 text-center">還沒有上架的地點</p>}
              {approved
                .filter(item => approvedView === 'all' || (approvedView === 'weekly' ? !!item.weekly_pick : visitStatus(item) !== 'collected'))
                .filter(item => item.category !== 'temple')
                .filter(item => !approvedSearch || item.name_zh?.toLowerCase().includes(approvedSearch.toLowerCase()) || item.name_en.toLowerCase().includes(approvedSearch.toLowerCase()))
                .map((item) => (
                  <ApprovedCard key={item.id} item={item} onRemove={handleRemove} onUpdate={handleUpdate} />
                ))}
            </div>
          </div>
        )}

        {tab === 'temple' && (
          <TemplePanel
            temples={approved.filter(l => l.category === 'temple')}
            places={[...approved].sort((a, b) => a.name_zh.localeCompare(b.name_zh, 'zh-Hant'))}
            onUpdate={handleUpdate}
            onRemove={handleRemove}
            onAdded={() => { setHasUnsaved(true); loadData() }}
          />
        )}
        {tab === 'diary' && <DiaryPanel onChanged={() => setHasUnsaved(true)} />}
        {tab === 'add' && <AddForm onAdded={() => { setHasUnsaved(true); loadData(); setTab('approved') }} />}
      </div>
      </div>
    </div>
  )
}
