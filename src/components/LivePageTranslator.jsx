import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { supabase } from '../lib/supabase'

const textState = new WeakMap()
const attributeState = new WeakMap()
const supportedAttributes = ['placeholder', 'title', 'aria-label']
const ignoredParents = 'script, style, noscript, textarea, input, select, option, code, pre, svg, [data-no-translate], .notranslate, .db__username, .db__side-user-name, .db__dropuser, .db__notifbody, .txtable td, .ov__acct-name, .txlist__meta, .acct__name, .acct__chip, .acct__co-field strong'
const ignoredAttributeElements = 'script, style, noscript, svg, [data-no-translate], .notranslate'
const rtlLanguages = new Set(['ar', 'fa', 'he', 'ur', 'ps', 'sd', 'ug', 'yi'])

function readCache(language) {
  try {
    return JSON.parse(localStorage.getItem(`lumina-translation-cache:${language}`) || '{}')
  } catch {
    return {}
  }
}

function writeCache(language, cache) {
  try {
    const entries = Object.entries(cache).slice(-1800)
    localStorage.setItem(`lumina-translation-cache:${language}`, JSON.stringify(Object.fromEntries(entries)))
  } catch { /* Translation remains available for the current page. */ }
}

function shouldTranslate(node) {
  const value = node.nodeValue || ''
  if (!value.trim() || /^([\d\s.,:+/%$€£¥()-]+)$/.test(value.trim())) return false
  return !node.parentElement?.closest(ignoredParents)
}

function restorePage() {
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  let node
  while ((node = walker.nextNode())) {
    const state = textState.get(node)
    if (!state) continue
    if (node.nodeValue === state.translated) node.nodeValue = state.source
    textState.delete(node)
  }
  document.body.querySelectorAll('*').forEach((element) => {
    const states = attributeState.get(element)
    if (!states) return
    for (const [name, state] of states) {
      if (element.getAttribute(name) === state.translated) element.setAttribute(name, state.source)
    }
    attributeState.delete(element)
  })
}

export default function LivePageTranslator() {
  const { i18n } = useTranslation()
  const language = i18n.language || 'en'

  useEffect(() => {
    restorePage()
    document.documentElement.lang = language
    document.documentElement.dir = rtlLanguages.has(language.split('-')[0]) ? 'rtl' : 'ltr'
    if (language === 'en') return undefined

    let stopped = false
    let scheduled = false
    let observer
    const cache = readCache(language)
    const pending = new Map()

    function applyText(node, source, translated) {
      if (stopped || !node.isConnected || node.nodeValue !== source) return
      textState.set(node, { source, translated, language })
      node.nodeValue = translated
    }

    function applyAttribute(element, name, source, translated) {
      if (stopped || !element.isConnected || element.getAttribute(name) !== source) return
      const states = attributeState.get(element) || new Map()
      states.set(name, { source, translated, language })
      attributeState.set(element, states)
      element.setAttribute(name, translated)
    }

    function enqueue(source, apply) {
      if (!source.trim()) return
      if (cache[source]) {
        apply(cache[source])
        return
      }
      const callbacks = pending.get(source) || []
      callbacks.push(apply)
      pending.set(source, callbacks)
    }

    function collectText(node) {
      if (!shouldTranslate(node)) return
      const state = textState.get(node)
      if (state && node.nodeValue === state.translated && state.language === language) return
      const source = state && node.nodeValue === state.translated ? state.source : node.nodeValue
      enqueue(source, (value) => applyText(node, source, value))
    }

    function collectElement(element) {
      if (!(element instanceof Element) || element.matches(ignoredAttributeElements)) return
      const states = attributeState.get(element) || new Map()
      for (const name of supportedAttributes) {
        const current = element.getAttribute(name)
        if (!current?.trim()) continue
        const state = states.get(name)
        if (state && current === state.translated && state.language === language) continue
        const source = state && current === state.translated ? state.source : current
        enqueue(source, (value) => applyAttribute(element, name, source, value))
      }
    }

    function collectTree(root) {
      if (root.nodeType === Node.TEXT_NODE) {
        collectText(root)
        return
      }
      if (root.nodeType !== Node.ELEMENT_NODE && root !== document.body) return
      if (root instanceof Element) collectElement(root)
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
      let node
      while ((node = walker.nextNode())) collectText(node)
      if (root instanceof Element) root.querySelectorAll('*').forEach(collectElement)
    }

    async function flush() {
      scheduled = false
      if (stopped || !pending.size) return
      const all = [...pending.entries()]
      pending.clear()
      for (let index = 0; index < all.length && !stopped; index += 60) {
        const batch = all.slice(index, index + 60)
        const { data, error } = await supabase.functions.invoke('translate', {
          body: { action: 'translate', target: language, texts: batch.map(([source]) => source) },
        })
        if (stopped) return
        if (error || !Array.isArray(data?.translations)) {
          window.dispatchEvent(new CustomEvent('lumina-translation-error', {
            detail: error?.message || data?.error || 'Translation request failed.',
          }))
          continue
        }
        observer.disconnect()
        batch.forEach(([source, callbacks], position) => {
          const translated = data.translations[position]
          if (typeof translated !== 'string') return
          cache[source] = translated
          callbacks.forEach((apply) => apply(translated))
        })
        writeCache(language, cache)
        observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: supportedAttributes })
      }
    }

    function scheduleFlush() {
      if (scheduled) return
      scheduled = true
      window.setTimeout(flush, 40)
    }

    observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === 'characterData') collectText(mutation.target)
        else if (mutation.type === 'attributes') collectElement(mutation.target)
        else mutation.addedNodes.forEach(collectTree)
      }
      if (pending.size) scheduleFlush()
    })
    observer.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: supportedAttributes })
    collectTree(document.body)
    if (pending.size) scheduleFlush()

    return () => {
      stopped = true
      observer.disconnect()
      restorePage()
    }
  }, [language])

  return null
}
