import type { Location } from './types'

// 從 Google 地址字串推導曼谷區域
const AREA_PATTERNS: Array<[RegExp, string]> = [
  [/thong lo|thonglor|thong lor/i, 'Thonglor'],
  [/ekkamai|ekamai/i, 'Ekkamai'],
  [/phrom phong|prompong|phrompong/i, 'Phrom Phong'],
  [/asok|asoke/i, 'Asok'],
  [/on nut|on-nut|onnut/i, 'On Nut'],
  [/udom suk/i, 'Udom Suk'],
  [/bearing|samrong/i, 'Bearing'],
  [/nana(?!\s*plaza)/i, 'Nana'],
  [/phloen chit|ploenchit|ploen chit/i, 'Ploenchit'],
  [/chit lom|chidlom/i, 'Chidlom'],
  [/siam(?!\s*paragon|\s*square|\s*center)/i, 'Siam'],
  [/ratchadamri/i, 'Ratchadamri'],
  [/silom/i, 'Silom'],
  [/surawong|surawongse/i, 'Surawong'],
  [/sathorn|sathon|สาทร/i, 'Sathorn'],
  [/charoen krung|charoenkrung/i, 'Charoen Krung'],
  [/ari\b/i, 'Ari'],
  [/phahon yothin|phahonyothin/i, 'Phahonyothin'],
  [/ratchayothin/i, 'Ratchayothin'],
  [/lat phrao|ladprao|lad phrao/i, 'Lat Phrao'],
  [/ratchadaphisek|ratchada\b/i, 'Ratchada'],
  [/huai khwang|huay kwang|huaikhwang/i, 'Huai Khwang'],
  [/chatuchak/i, 'Chatuchak'],
  [/mo chit/i, 'Mo Chit'],
  [/don mueang|don muang/i, 'Don Mueang'],
  [/yaowarat/i, 'Yaowarat'],
  [/pom prap/i, 'Yaowarat'],
  [/khao san|khaosan|ko san/i, 'Khao San'],
  [/bang rak|bangrak/i, 'Bang Rak'],
  [/pratunam/i, 'Pratunam'],
  [/ratchathewi/i, 'Ratchathewi'],
  [/bang phlat|bangphlat/i, 'Bang Phlat'],
  [/thon buri|thonburi/i, 'Thon Buri'],
  [/khlong san/i, 'Khlong San'],
  [/phra khanong/i, 'Phra Khanong'],
  [/wang thong lang/i, 'Wang Thong Lang'],
  [/min buri/i, 'Min Buri'],
  // 區級 fallback
  [/watthana|วัฒนา|khlong tan|คลองตัน|khlong toei|คลองเตย/i, 'Sukhumvit'],
  [/พระโขนง/i, 'Phra Khanong'],
  [/phra nakhon/i, 'Old City'],
  [/samphanthawong/i, 'Yaowarat'],
  [/pathum wan|pathumwan|ปทุมวัน/i, 'Siam'],
  [/phaya ?thai|พญาไท/i, 'Phaya Thai'],
  [/bang sue/i, 'Bang Sue'],
]

export function extractArea(address: string): string {
  for (const [pattern, area] of AREA_PATTERNS) {
    if (pattern.test(address)) return area
  }
  // 都對不到就用地址裡的行政區（Khet X），比籠統的 Bangkok 有用
  const khet = address.match(/Khet ([A-Z][a-z]+(?: [A-Z][a-z]+)*)/)
  return khet ? khet[1] : 'Bangkok'
}

// 行政區名（Khet）改顯示成大家熟悉的街區名。只收單店的行政區，舊的 /area/<行政區> 網址會轉到新街區頁
export const AREA_ALIAS: Record<string, string> = {
  'Pom Prap Sattru Phai': 'Yaowarat',
  'Phra Nakhon': 'Old City',
  'Suan Luang': 'On Nut',
  'Din Daeng': 'Ratchada',
  'Chidlom': 'Ploenchit',
  'Phahonyothin': 'Ari',
}

// 取得地點區域：優先用已存的 area，沒有就從地址即時推導
export function getArea(loc: Pick<Location, 'area' | 'address'>): string {
  const stored = loc.area?.trim()
  const raw = stored && stored !== 'Bangkok' ? stored : loc.address ? extractArea(loc.address) : 'Bangkok'
  return AREA_ALIAS[raw] ?? raw
}

