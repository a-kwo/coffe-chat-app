import { createClient } from 'npm:@supabase/supabase-js@2.120.0'

const admin = createClient(
  Deno.env.get('SUPABASE_URL')!,
  Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  { auth: { persistSession: false, autoRefreshToken: false } },
)

Deno.serve(async (request) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'apikey, authorization, content-type, x-client-info',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Cache-Control': 'no-store',
  }
  const reply = (message: string, status: number) => Response.json({ message }, { status, headers })

  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
  if (request.method !== 'POST') return reply('Use POST.', 405)

  const body = await request.json().catch(() => null)
  const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : ''
  const password = body?.password
  if (!/^[a-z0-9_]{3,24}$/.test(username)) return reply('Use 3–24 letters, numbers, or underscores.', 400)
  if (typeof password !== 'string' || password.length < 12 || new TextEncoder().encode(password).length > 72) {
    return reply('Use a password with at least 12 characters and at most 72 bytes.', 400)
  }

  const ip = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-real-ip') ?? 'unknown'
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ip))
  const bucket = 'ip:' + Array.from(new Uint8Array(digest), value => value.toString(16).padStart(2, '0')).join('')
  const { data: allowed, error: limitError } = await admin.rpc('reserve_boba_signup', { client_bucket: bucket })
  if (limitError) return reply('Couldn’t start signup. Try again shortly.', 503)
  if (!allowed) return reply('Too many signup attempts. Try again later.', 429)

  // Auth uses this reserved, non-deliverable identifier internally.
  const { error } = await admin.auth.admin.createUser({
    email: `${username}@accounts.bobachats.invalid`,
    password,
    email_confirm: true,
  })
  if (error?.code === 'email_exists' || error?.code === 'user_already_exists') {
    return reply('That username is already taken.', 409)
  }
  if (error?.code === 'weak_password') return reply('Choose a stronger password.', 400)
  if (error) {
    console.error('Username registration failed', error.code, error.status)
    return reply('Couldn’t create your account. Try again shortly.', 503)
  }

  return reply('Account created.', 201)
})
