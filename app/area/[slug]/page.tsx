import { notFound, permanentRedirect } from 'next/navigation'
import { byVisitRank } from '@/lib/visit'
import type { Metadata } from 'next'
import { readVisibleLocations } from '@/lib/data'
import { listAreas, slugToArea, areaToSlug } from '@/lib/collections'
import { getArea, AREA_ALIAS } from '@/lib/area'
import { CollectionView } from '@/components/CollectionView'
import { JsonLd } from '@/components/JsonLd'
import { itemListJsonLd } from '@/lib/jsonLd'

export const revalidate = 3600

export function generateStaticParams() {
  return listAreas(readVisibleLocations()).map((a) => ({ slug: a.slug }))
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const area = slugToArea(slug, readVisibleLocations())
  if (!area) return {}
  const titleZh = `${area} 美食咖啡廳推薦｜曼谷在地精選`
  const descZh = `住在曼谷的人精選 ${area} 的咖啡廳、餐廳、酒吧與打卡景點，幫你規劃 ${area} 一日散步路線。`
  return {
    title: titleZh,
    description: descZh,
    alternates: { canonical: `/area/${slug}` },
    openGraph: { title: titleZh, description: descZh, type: 'website' },
  }
}

export default async function AreaPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const all = readVisibleLocations()
  const area = slugToArea(slug, all)
  if (!area) {
    // 行政區名改成街區名後，舊網址轉到新的街區頁
    const alias = Object.entries(AREA_ALIAS).find(([from]) => areaToSlug(from) === slug.toLowerCase())
    if (alias) permanentRedirect(`/area/${areaToSlug(alias[1])}`)
    notFound()
  }

  const locations = all
    .filter((l) => getArea(l) === area)
    .sort(byVisitRank)

  return (
    <>
      <JsonLd data={itemListJsonLd(`${area} 在地精選`, `/area/${slug}`, locations)} />
      <CollectionView
        locations={locations}
        h1Zh={`${area} 在地精選`}
        h1En={`${area} Local Picks`}
        descZh={`住在曼谷的人精選 ${area} 的咖啡廳、餐廳、酒吧與打卡景點。`}
        descEn={`Hand-picked spots in ${area}, Bangkok — cafes, eats, bars and more.`}
        icon="place"
        related={[]}
      />
    </>
  )
}
