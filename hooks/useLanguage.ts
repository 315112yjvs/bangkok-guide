'use client'
import { useState, useEffect } from 'react'
import type { Lang } from '@/lib/i18n'

// 全站頂欄與頁面各自呼叫這個 hook：切換語言時發一個事件，同一頁上的其他元件跟著換
const EVENT = 'bkk-lang'

export function useLanguage() {
  const [lang, setLangState] = useState<Lang>('zh')

  useEffect(() => {
    const stored = localStorage.getItem('lang') as Lang | null
    if (stored === 'zh' || stored === 'en') setLangState(stored)
    const onChange = (e: Event) => {
      const l = (e as CustomEvent<Lang>).detail
      if (l === 'zh' || l === 'en') setLangState(l)
    }
    window.addEventListener(EVENT, onChange)
    return () => window.removeEventListener(EVENT, onChange)
  }, [])

  // <html lang> 跟著切換：螢幕閱讀器、翻譯工具、搜尋引擎才知道現在是哪個語言
  useEffect(() => {
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-TW'
  }, [lang])

  function setLang(l: Lang) {
    setLangState(l)
    localStorage.setItem('lang', l)
    window.dispatchEvent(new CustomEvent(EVENT, { detail: l }))
  }

  return { lang, setLang }
}
