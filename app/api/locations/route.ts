import { NextRequest, NextResponse } from 'next/server'
import { v4 as uuidv4 } from 'uuid'
import { transact, isOnline } from '@/lib/store'
import { txLocations, txWriteLocations, txPending, txWritePending, txRemovePhotos } from '@/lib/data'
import { txLocalizePhotos } from '@/lib/googlePhotos'
import type { Location, PendingLocation } from '@/lib/types'
import { isTrendingFresh } from '@/lib/tags'
import { withErrors } from '@/lib/apiError'
import { makeSlug } from '@/lib/autoSlug'
import { generateDescription } from '@/lib/generateDescription'

// 每次都讀最新資料，不在建置時先跑
export const dynamic = 'force-dynamic'

export const runtime = 'nodejs'
export const maxDuration = 120

async function handleGET() {
  return NextResponse.json(await transact('read', txLocations))
}

// POST: approve a pending item (body: { action:'approve', id:string }) OR add a manual location (body: { action:'add', ...fields })
async function handlePOST(req: NextRequest) {
  const body = await req.json()

  if (body.action === 'approve') {
    const result = await transact(`上架 ${body.id}`, async (tx) => {
      const pending = await txPending(tx)
      const item = pending.find((p) => p.id === body.id)
      if (!item) return null
      const { scraped_at, ...rest } = item as PendingLocation
      void scraped_at
      let approved: Location = {
        ...rest,
        ...(body.category ? { category: body.category } : {}),
        ...(body.tag ? { tag: body.tag } : {}),
        approved_at: new Date().toISOString(),
      }
      if (approved.tag === 'trending' && !isTrendingFresh(approved)) approved.trending_at = new Date().toISOString()
      if (approved.tag === 'trending' && body.tag === 'trending' && item.tag !== 'trending' && item.tag) approved.base_tag = item.tag
      // 正式站沒有 Python，上架當下就把照片存成網站自己的檔案
      if (isOnline) approved = await txLocalizePhotos(tx, approved)
      const current = await txLocations(tx)
      if (!approved.slug) approved.slug = await makeSlug(approved.name_en, new Set(current.map((l) => l.slug ?? '')))
      txWriteLocations(tx, [...current, approved])
      txWritePending(tx, pending.filter((p) => p.id !== body.id))
      return approved
    })
    if (!result) return NextResponse.json({ error: 'Not found' }, { status: 404 })
    return NextResponse.json({ ok: true })
  }

  // Manual add
  const location: Location = {
    ...body,
    id: uuidv4(),
    approved_at: new Date().toISOString(),
  }
  // 手動選「話題爆紅」要記下時間，不然會被當成過期的爆紅，直接顯示成在地私藏
  if (location.tag === 'trending') location.trending_at = new Date().toISOString()
  if (location.social_embed_url) location.featured = true
  if (location.featured) location.featured_at = new Date().toISOString()
  // 描述沒填或只寫幾個字（例如「咖啡廳」），儲存時自動請 AI 寫；失敗就保留原本填的
  if ((location.description_zh ?? '').trim().length < 20 && location.name_en?.trim()) {
    try {
      const d = await generateDescription({ name_en: location.name_en, address: location.address, source_url: location.source_url, category: location.category })
      location.description_zh = d.description_zh
      if (d.description_en) location.description_en = d.description_en
    } catch (e) {
      console.warn('[add] 自動生成描述失敗', e instanceof Error ? e.message : e)
    }
  }
  await transact(`新增 ${location.name_zh ?? location.name_en}`, async (tx) => {
    const loc = isOnline ? await txLocalizePhotos(tx, location) : location
    const current = await txLocations(tx)
    if (!loc.slug) loc.slug = await makeSlug(loc.name_en, new Set(current.map((l) => l.slug ?? '')))
    txWriteLocations(tx, [...current, loc])
  })
  return NextResponse.json({ ok: true, id: location.id })
}

// PATCH: update fields on an approved location
async function handlePATCH(req: NextRequest) {
  const { id, ...updates } = await req.json()
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })
  const found = await transact(`修改 ${id}`, async (tx) => {
    const locations = await txLocations(tx)
    const idx = locations.findIndex((l) => l.id === id)
    if (idx === -1) return false
    // 後台手動改成「話題爆紅」：從現在起算兩個月，期滿退回原本的標籤
    // （已經過期的爆紅店重新選一次，也會重新起算）
    if (updates.tag === 'trending' && !(locations[idx].tag === 'trending' && isTrendingFresh(locations[idx]))) {
      updates.trending_at = new Date().toISOString()
      if (locations[idx].tag && locations[idx].tag !== 'trending') updates.base_tag = locations[idx].tag
    }
    // 勾選「曼谷人帶你去」記下時間，首頁照勾選時間新到舊排
    // 第一次貼上站主影片連結：自動放進「曼谷人帶你去」
    if (updates.social_embed_url && !locations[idx].social_embed_url && !locations[idx].featured && updates.featured === undefined) updates.featured = true
    if (updates.featured === true && !locations[idx].featured) updates.featured_at = new Date().toISOString()
    if (updates.featured === false) updates.featured_at = undefined
    // 勾「本週」記下時間：首頁本週區照勾選時間新到舊排，「本週更新於」日期也用它
    if (updates.weekly_pick === true && !locations[idx].weekly_pick) updates.weekly_at = new Date().toISOString()
    if (updates.weekly_pick === false) updates.weekly_at = undefined
    locations[idx] = { ...locations[idx], ...updates }
    txWriteLocations(tx, locations)
    return true
  })
  if (!found) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return NextResponse.json({ ok: true })
}

// DELETE: remove an approved location by id
async function handleDELETE(req: NextRequest) {
  const { id } = await req.json()
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })
  await transact(`刪除 ${id}`, async (tx) => {
    txWriteLocations(tx, (await txLocations(tx)).filter((l) => l.id !== id))
    // 本機的照片資料夾由「存檔並上傳」時的下載腳本清理；正式站這裡直接清
    if (isOnline) await txRemovePhotos(tx, id)
  })
  return NextResponse.json({ ok: true })
}

export const GET = withErrors(handleGET)
export const POST = withErrors(handlePOST)
export const PATCH = withErrors(handlePATCH)
export const DELETE = withErrors(handleDELETE)
