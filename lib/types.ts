export type Category = 'food' | 'cafe' | 'shopping' | 'nightlife' | 'hotel' | 'attraction' | 'temple'
export type Source = 'pantip' | 'wongnai' | 'googlemaps' | 'tiktok' | 'instagram' | 'media' | 'manual'
// 2026-11-03 拿掉「新開幕」：舊資料若還有 new_opening，顯示時當成在地私藏（lib/tags.ts）
export type LocationTag = 'trending' | 'hidden_gem' | 'evergreen'

// 爬蟲「找熱點」留下的出處：哪個網址、標題、以及它怎麼說這家店
// facts：來源原文裡關於這家店的具體事實摘要（位置、招牌、特色），寫介紹時當依據
export type Evidence = { url: string; title: string; quote: string; facts?: string }

// 拜拜（寺廟、神壇）專屬資訊，只有 category 為 temple 的地點才有
export type TempleInfo = {
  deity_zh: string        // 主祀神明
  wishes_zh: string[]     // 求什麼
  steps_zh: string[]      // 怎麼拜（依序）
  offerings_zh: string[]  // 供品
  hours_zh?: string       // 參拜時間
  tips_zh?: string[]      // 注意事項（服裝、禁忌、還願）
  thai?: { th: string; read: string; zh: string; en?: string }[]  // 泰文小知識：泰文、念法、意思
  // 英文版（英文介面用；沒填的欄位會退回顯示中文）
  deity_en?: string
  wishes_en?: string[]
  steps_en?: string[]
  offerings_en?: string[]
  hours_en?: string
  tips_en?: string[]
}

// 到訪狀態三級：filmed 曼谷人拍過（有影片）／visited 曼谷人去過（親自到訪）／collected 收藏待訪（還沒去）
export type VisitStatus = 'filmed' | 'visited' | 'collected'

export type Location = {
  id: string
  slug?: string          // 網址用的英文店名 slug（由 name_en 產生，readLocations 自動補上）
  old_slugs?: string[]   // 改名前的舊 slug，舊網址會永久轉到新 slug
  featured?: boolean     // 站主推薦：出現在首頁最上面「曼谷人帶你去」
  featured_at?: string   // 勾選推薦的時間，越新排越前面
  video_cover?: string   // 站主影片封面（本機檔路徑），只在「曼谷人帶你去」與 /ig 頁顯示，其他地方用 photos[0]
  photo_focus?: Record<string, number> // 照片上文字區塊的垂直中心（0～100），卡片裁切時對準這裡
  name_zh: string
  name_en: string
  name_th?: string       // Thai name for copy-to-taxi
  description_zh: string
  description_en: string
  category: Category
  address: string
  address_th?: string    // Thai address for copy-to-taxi
  lat: number
  lng: number
  photos: string[]           // 本機檔路徑（/photos/...）或 Google 照片 ref（places/...）
  photo_refs?: string[]      // 已改用本機檔的店：原本的 Google 照片 ref（日後重抓時用）
  source: Source
  source_url: string
  rating: number
  price_range: 1 | 2 | 3 | 4
  tag?: LocationTag      // editorial classification
  trending_at?: string   // 最後一次確認在社群上爆紅的時間（超過 60 天自動退回 base_tag，見 lib/tags.ts）
  base_tag?: LocationTag // 爆紅期過後要退回的標籤
  area?: string          // Bangkok neighbourhood, e.g. "Thonglor", "Silom"
  highlights?: string[]
  hashtags?: string[]    // Thai/EN trending hashtags
  local_ratio?: number   // 0–100 (% local customers)
  curator_note?: string      // short personal observation from the site owner
  social_embed_url?: string  // TikTok or Instagram post URL to embed
  has_video?: boolean        // 卡片用：有站主影片（卡片資料不帶影片網址，只帶這個旗標）
  mentions?: number          // 找熱點時被幾個不同來源提到（待審排序用）
  evidence?: Evidence[]      // 提到這家店的來源清單（待審時判斷為什麼紅）
  temple?: TempleInfo        // 拜拜頁專屬內容
  approved_at?: string
  // ---- 2026-12-17 首頁改版新增（「編輯台」首頁用）----
  visit_status?: VisitStatus // 後台手動標；有站主影片（social_embed_url，也就是 reel_url）一律算 filmed，見 lib/visit.ts
  verdict?: string           // 曼谷人一句話：15 字內的個人判斷，卡片優先顯示這句
  suitable_for?: string      // 適合誰（一句）
  not_for?: string           // 不適合誰（一句）
  weekly_pick?: boolean      // 本週入選：勾了才進首頁「本週曼谷人在瘋什麼」
  weekly_at?: string         // 勾選本週的時間（排序、首頁「更新於」日期用）
  weekly_reason?: string     // 本週入選理由（為什麼這週紅），沒寫就不進本週區
  expiry_date?: string       // 快閃／展覽截止日 YYYY-MM-DD，過期自動移出本週區
  // 卡片用（toCardLocation 由伺服器算好，不存檔）
  card_line_zh?: string      // 卡片一句話：verdict，沒有就用介紹第一句（在句號處截）
  card_line_en?: string
  station?: string           // 最近車站，如「BTS Chit Lom」
  // 以下兩欄來自 data/hours.json，讀取時才併進來，不會寫回 locations.json
  hours?: string[][] | 'always'   // 每週營業時間（週一到週日）
  reviews?: number                // Google 評論數
  closed?: 'permanent' | 'temporary'  // Google 顯示歇業（同樣來自 hours.json）
}

export type PendingLocation = Omit<Location, 'approved_at'> & {
  scraped_at: string
}
