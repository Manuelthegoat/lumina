import { useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../lib/supabase'

const fallbackChoices = [
  { code: 'en', name: 'English' },
  { code: 'es', name: 'Spanish' },
  { code: 'fr', name: 'French' },
]

export default function LanguageSwitcher() {
  const { i18n, t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [choices, setChoices] = useState(fallbackChoices)
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState('')
  const [translationError, setTranslationError] = useState('')
  const rootRef = useRef(null)
  const currentCode = i18n.language?.split('-')[0] || 'en'
  const current = choices.find((choice) => choice.code === i18n.language) || choices.find((choice) => choice.code === currentCode) || { code: currentCode, name: currentCode.toUpperCase() }
  const visibleChoices = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return needle ? choices.filter((choice) => `${choice.name} ${choice.code}`.toLowerCase().includes(needle)) : choices
  }, [choices, query])

  useEffect(() => {
    function handlePointerDown(event) {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false)
    }
    function handleKeyDown(event) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [])

  useEffect(() => {
    function onTranslationError(event) {
      setTranslationError(event.detail || 'Some text could not be translated.')
    }
    window.addEventListener('lumina-translation-error', onTranslationError)
    return () => window.removeEventListener('lumina-translation-error', onTranslationError)
  }, [])

  useEffect(() => {
    if (!open || choices.length > fallbackChoices.length) return
    let active = true
    setLoading(true)
    supabase.functions.invoke('translate', { body: { action: 'languages' } })
      .then(({ data, error }) => {
        if (!active) return
        if (error || !Array.isArray(data?.languages)) {
          setLoadError(error?.message || data?.error || 'Could not load the full language list.')
          return
        }
        const next = data.languages
          .filter((item) => item?.code && item?.name)
          .sort((a, b) => a.name.localeCompare(b.name))
        if (next.length) setChoices(next)
        setLoadError('')
      })
      .catch((error) => {
        if (active) setLoadError(error.message || 'Could not load the full language list.')
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [open, choices.length])

  async function chooseLanguage(code) {
    setTranslationError('')
    await i18n.changeLanguage(code)
    try { localStorage.setItem('lumina-language', code) } catch { /* Language still changes for this session. */ }
    setQuery('')
    setOpen(false)
  }

  return (
    <div className="language-switcher" ref={rootRef}>
      {open && <div className="language-switcher__menu" role="dialog" aria-label={t('languages.label')}>
        <input
          className="language-switcher__search"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search languages"
          aria-label="Search languages"
          autoFocus
        />
        {loading && <div className="language-switcher__message">Loading languages…</div>}
        {loadError && <div className="language-switcher__message" role="status">{loadError}</div>}
        {translationError && <div className="language-switcher__message" role="status">{translationError}</div>}
        <div className="language-switcher__options" role="listbox" aria-label={t('languages.label')}>
          {visibleChoices.map((choice) => (
            <button key={choice.code} type="button" role="option" aria-selected={i18n.language === choice.code} onClick={() => chooseLanguage(choice.code)}>
              <span>{choice.name}</span><small>{choice.code}</small>
              {i18n.language === choice.code && <span className="language-switcher__check" aria-hidden="true">✓</span>}
            </button>
          ))}
          {!loading && visibleChoices.length === 0 && <div className="language-switcher__message">No languages match.</div>}
        </div>
      </div>}
      <button className="language-switcher__trigger" type="button" aria-label={`${t('languages.label')}: ${current.name}`} aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        <span>{current.name}</span>
        <svg className={open ? 'is-open' : ''} width="16" height="16" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 9 6 6 6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      </button>
    </div>
  )
}
