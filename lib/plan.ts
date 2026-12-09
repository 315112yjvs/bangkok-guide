// 自己排的行程：存在瀏覽器 localStorage，分享時整份寫進網址。
// 網址格式 /plan?d=<第1天>~<第2天>…，每天是店家 id 前 8 碼用 . 隔開（跟收藏清單分享同一套 id）
import { LIST_ID_LEN } from './shareList'

export const PLAN_KEY = 'trip_plan'
export const MAX_DAYS = 14
export const MAX_STOPS_PER_DAY = 20

export type Plan = { days: string[][] }   // 每天依序的店家 id

export const emptyPlan = (): Plan => ({ days: [[]] })

export function encodePlan(plan: Plan): string {
  return plan.days.map((d) => d.map((id) => id.slice(0, LIST_ID_LEN)).join('.')).join('~')
}

// 解回每天的 id 前綴；格式不對的片段直接丟掉
export function decodePlan(d: string | null | undefined): string[][] {
  if (!d) return []
  return d
    .split('~')
    .slice(0, MAX_DAYS)
    .map((day) => day.split('.').filter((s) => /^[0-9a-f]{8}$/.test(s)).slice(0, MAX_STOPS_PER_DAY))
}

export function loadPlan(): Plan {
  try {
    const p = JSON.parse(localStorage.getItem(PLAN_KEY) ?? 'null') as Plan | null
    if (p && Array.isArray(p.days) && p.days.length > 0 && p.days.every(Array.isArray)) return { days: p.days.slice(0, MAX_DAYS) }
  } catch { /* 壞掉的資料就重來 */ }
  return emptyPlan()
}

export function savePlan(plan: Plan) {
  localStorage.setItem(PLAN_KEY, JSON.stringify(plan))
}

export const planStopCount = (plan: Plan) => plan.days.reduce((n, d) => n + d.length, 0)
