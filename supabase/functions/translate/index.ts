import { createClient } from 'npm:@supabase/supabase-js@2'

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

function decodeGoogleText(value: string) {
  return value.replace(/&(#x[\da-f]+|#\d+|amp|lt|gt|quot|#39);/gi, (entity, code: string) => {
    const named: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'" }
    if (code[0] !== '#') return named[code.toLowerCase()] ?? entity
    const number = code[1]?.toLowerCase() === 'x'
      ? Number.parseInt(code.slice(2), 16)
      : Number.parseInt(code.slice(1), 10)
    return Number.isFinite(number) ? String.fromCodePoint(number) : entity
  })
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return json({ error: 'Method not allowed.' }, 405)

  const authorization = request.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) return json({ error: 'Sign in to use translation.' }, 401)

  const supabaseUrl = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  const googleKey = Deno.env.get('GOOGLE_TRANSLATE_API_KEY')
  if (!supabaseUrl || !anonKey) return json({ error: 'Supabase function auth is not configured.' }, 500)
  if (!googleKey) return json({ error: 'Google Cloud Translation is not configured yet.' }, 503)

  const supabase = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })
  const { data: { user }, error: authError } = await supabase.auth.getUser(authorization.slice(7))
  if (authError || !user) return json({ error: 'Sign in to use translation.' }, 401)

  let body: { action?: string; target?: string; texts?: unknown }
  try {
    body = await request.json()
  } catch {
    return json({ error: 'Invalid request body.' }, 400)
  }

  if (body.action === 'languages') {
    const response = await fetch(`https://translation.googleapis.com/language/translate/v2/languages?target=en&key=${encodeURIComponent(googleKey)}`)
    const result = await response.json()
    if (!response.ok) return json({ error: result.error?.message || 'Could not load supported languages.' }, 502)
    return json({ languages: (result.data?.languages || []).map((language: { language: string; name?: string }) => ({ code: language.language, name: language.name || language.language })) })
  }

  if (body.action !== 'translate' || typeof body.target !== 'string' || !/^[a-z]{2,3}(?:-[A-Za-z0-9]{2,8})?$/.test(body.target)) {
    return json({ error: 'Choose a supported language.' }, 400)
  }
  if (!Array.isArray(body.texts) || body.texts.length < 1 || body.texts.length > 60) {
    return json({ error: 'Send between 1 and 60 text strings.' }, 400)
  }
  const texts = body.texts
  if (texts.some((text) => typeof text !== 'string' || text.length > 3000)
      || texts.reduce((total, text) => total + (typeof text === 'string' ? text.length : 0), 0) > 18000) {
    return json({ error: 'Translation request is too large.' }, 413)
  }

  const response = await fetch(`https://translation.googleapis.com/language/translate/v2?key=${encodeURIComponent(googleKey)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ q: texts, target: body.target, format: 'text' }),
  })
  const result = await response.json()
  if (!response.ok) return json({ error: result.error?.message || 'Translation failed.' }, 502)
  return json({ translations: (result.data?.translations || []).map((item: { translatedText: string }) => decodeGoogleText(item.translatedText)) })
})
