// 連鎖品牌：開新分店不算「新開幕」，用店名再搜也只會搜到整個品牌的貼文，熱度不準，找熱點時直接略過。
// 名單只放在曼谷常見、分店多的品牌；寫小寫英文，比對時只看完整的字（"mk" 不會吃到 "mkt"）。
export const CHAIN_BRANDS = [
  // 咖啡、茶飲
  'starbucks', 'arabica', 'cafe amazon', 'café amazon', 'black canyon', 'inthanin', 'tom n toms', 'blue bottle',
  'luckin', 'cotti coffee', 'tim hortons', 'kamu', 'cha tra mue', 'chatramue', 'mixue', 'chagee', 'gong cha',
  'koi the', 'koi thé', 'tealive', 'nana\'s green tea', 'tsujiri', 'bearhouse', 'pacamara', 'd\'oro',
  // 甜點、麵包
  'after you', 'mister donut', 'dunkin', 'krispy kreme', 'swensen\'s', 'swensens', 'dairy queen', 'auntie anne\'s',
  'bake cheese tart', 'kyo roll en', 'yole', 'baskin robbins', 'gelato fresco', 'iberry',
  // 餐廳
  'din tai fung', 'mk restaurant', 'mk restaurants', 'mk gold', 'fuji restaurant', 'yayoi', 'ootoya', 'sukishi',
  'shabushi', 'bar b q plaza', 'bar-b-q plaza', 'hai di lao', 'haidilao', 'mo-mo-paradise', 'momo paradise',
  'kagonoya', 'gyu-kaku', 'gyukaku', 'pepper lunch', 'yoshinoya', 'coco ichibanya', 'ichiran', 'ippudo',
  'sushiro', 'kura sushi', 'genki sushi', 'sushi hiro', 'zen restaurant', 'bonchon', 'nara thai',
  'greyhound cafe', 'sizzler', 'santa fe', 'jones salad', 'jones\' salad', 'salad factory', 'kfc', 'mcdonald\'s',
  'mcdonalds', 'burger king', 'texas chicken', 'pizza hut', 'the pizza company', 'shake shack', 'five guys',
  'subway', 'chester\'s', 'sukiya', 'katsuya', 'tonkatsu wako', 'saboten', 'chabuton', 'kouen', 'hot pot inter',
  'savoey', 'somboon seafood', 'kub kao kub pla', 'laem charoen', 'audrey cafe', 'audrey café', 'kiss me doll',
]

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const CHAIN_RE = new RegExp(`(^|[^a-z0-9])(${CHAIN_BRANDS.map(escape).join('|')})($|[^a-z0-9])`, 'i')

export function isChain(name: string): boolean {
  return CHAIN_RE.test(name.toLowerCase().replace(/[’`]/g, '\''))
}
