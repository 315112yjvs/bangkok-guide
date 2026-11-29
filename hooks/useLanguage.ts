'use client'
import { useState, useEffect } from 'react'
import type { Lang } from '@/lib/i18n'

export function useLanguage() {
  const [lang, setLangState] = useState<Lang>('zh')

  useEffect(() => {
    const stored = localStorage.getItem('lang') as Lang | null
    if (stored === 'zh' || stored === 'en') setLangState(stored)
  }, [])

  // <html lang> 跟著切換：螢幕閱讀器、翻譯工具、搜尋引擎才知道現在是哪個語言
  useEffect(() => {
    document.documentElement.lang = lang === 'en' ? 'en' : 'zh-TW'
  }, [lang])

  function setLang(l: Lang) {
    setLangState(l)
    localStorage.setItem('lang', l)
  }

  return { lang, setLang }
}
