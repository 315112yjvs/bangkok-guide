// Google Maps 多站路線網址（Maps URLs API）。
// 有 place id 就帶店名＋place id，Google 才會指到正確的店；只給座標會被吸到附近別家（例如博物館裡的 Silk Cafe）
export type DirStop = { name: string; lat: number; lng: number; placeId?: string | null }

// Google 一條路線最多起點＋終點＋9 個中途站
export const MAX_DIR_STOPS = 11

export function directionsUrl(stops: DirStop[], travelmode?: 'walking' | 'driving' | 'transit'): string {
  const list = stops.slice(0, MAX_DIR_STOPS)
  const coord = (s: DirStop) => `${s.lat},${s.lng}`
  const pt = (s: DirStop) => (s.placeId ? s.name : coord(s))
  // 只有一站：開那家店的地圖頁
  if (list.length === 1) {
    const s = list[0]
    const q = new URLSearchParams({ api: '1', query: s.placeId ? s.name : coord(s) })
    if (s.placeId) q.set('query_place_id', s.placeId)
    return `https://www.google.com/maps/search/?${q.toString()}`
  }
  const first = list[0]
  const last = list[list.length - 1]
  const mid = list.slice(1, -1)
  const params = new URLSearchParams({ api: '1', origin: pt(first), destination: pt(last) })
  if (travelmode) params.set('travelmode', travelmode)
  if (first.placeId) params.set('origin_place_id', first.placeId)
  if (last.placeId) params.set('destination_place_id', last.placeId)
  if (mid.length) {
    // 中途站要全部都有 place id 才帶店名，否則一律用座標
    const allIds = mid.every((s) => s.placeId)
    params.set('waypoints', mid.map((s) => (allIds ? pt(s) : coord(s))).join('|'))
    if (allIds) params.set('waypoint_place_ids', mid.map((s) => s.placeId).join('|'))
  }
  return `https://www.google.com/maps/dir/?${params.toString()}`
}
