/** @type {import('next').NextConfig} */
const nextConfig = {
  // 本機照片檔內容不會變（重抓也是整批換），讓瀏覽器記 30 天，回訪不用每張都重新確認
  async headers() {
    return [{ source: '/photos/:path*', headers: [{ key: 'Cache-Control', value: 'public, max-age=2592000' }] }]
  },
  experimental: {
    // 地點分享圖（動態 OG）在執行時用 fs 讀資料檔與字型，Next 的自動追蹤沒抓到，
    // 部署到 Vercel 後函式裡沒有這些檔案會直接 500，所以明確指定要打包進去。
    outputFileTracingIncludes: {
      '/location/*/opengraph-image': ['./data/locations.json', './public/fonts/og-openhuninn.woff', './public/fonts/og-noto-thai.woff'],
    },
  },
  images: {
    // Vercel 依螢幕大小縮圖並轉成 AVIF/WebP。照片網址內容不會變（新上傳的檔名都不同），快取一個月
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 2678400,
    // 縮圖會計費，2026-12-28 曾被機器人狂刷。只開放站上真的用到的圖片、尺寸與品質，
    // 避免別人拿我們的額度處理外站圖片，或用各種寬度組合逼出大量新縮圖。
    // 新增圖片來源（新的 public 資料夾、外站網域）時要加進這裡，不然圖片會 400
    deviceSizes: [640, 828, 1200, 1920],
    imageSizes: [64, 128, 256, 384],
    qualities: [75],
    localPatterns: [
      { pathname: '/photos/**' },
      { pathname: '/diary/**' },
      { pathname: '/api/photo' },
      { pathname: '/hero-bangkok.jpg', search: '' },
      { pathname: '/logo-circle.png', search: '' },
    ],
    // 只有兩張預設後備圖來自 Unsplash（lib/photo.ts、AdminPanel.tsx）
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com', pathname: '/photo-1552911180-2a7279af1b85' },
      { protocol: 'https', hostname: 'images.unsplash.com', pathname: '/photo-1508009603885-50cf7c579365' },
    ],
  },
}

export default nextConfig
