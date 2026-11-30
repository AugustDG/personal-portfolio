import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { accessAuth } from './access-auth'

const TEAM = 'team.cloudflareaccess.com'
const AUD = 'test-aud'
const ORIGIN = 'https://cms.example.com'
const ADMIN = { id: 'u1', email: 'me@example.com', role: 'admin', is_super_admin: 0 }

let signingKey: CryptoKey
let otherKey: CryptoKey

const b64url = (data: string | ArrayBuffer) =>
  Buffer.from(typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data)).toString('base64url')

async function token(claims: Record<string, unknown>, key = signingKey, kid = 'k1') {
  const now = Math.floor(Date.now() / 1000)
  const head = b64url(JSON.stringify({ alg: 'RS256', kid }))
  const body = b64url(JSON.stringify({ aud: [AUD], iss: `https://${TEAM}`, email: ADMIN.email, iat: now, exp: now + 600, ...claims }))
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${head}.${body}`))

  return `${head}.${body}.${b64url(sig)}`
}

async function rsaKey(): Promise<CryptoKeyPair> {
  return crypto.subtle.generateKey(
    { name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' },
    true,
    ['sign', 'verify'],
  ) as Promise<CryptoKeyPair>
}

/** Runs the middleware against a fake Hono context and returns the user it set, if any. */
async function run(opts: { headers?: Record<string, string>; method?: string; env?: Record<string, unknown>; user?: unknown }) {
  const vars = new Map<string, unknown>(opts.user ? [['user', opts.user]] : [])
  const raw = new Request(`${ORIGIN}/admin/content`, { method: opts.method ?? 'GET', headers: opts.headers ?? {} })
  const db = {
    prepare: () => ({
      bind: (email: string) => ({ first: async () => (email.toLowerCase() === ADMIN.email ? ADMIN : null) }),
    }),
  }
  const c = {
    env: opts.env ?? { DB: db, ACCESS_TEAM_DOMAIN: TEAM, ACCESS_AUD: AUD },
    req: { raw, method: raw.method, header: (name: string) => raw.headers.get(name) ?? undefined },
    get: (k: string) => vars.get(k),
    set: (k: string, v: unknown) => vars.set(k, v),
  }
  const next = vi.fn(async () => {})

  await accessAuth()(c as never, next)
  expect(next).toHaveBeenCalledOnce()

  return vars.get('user') as { userId: string; role: string } | undefined
}

beforeAll(async () => {
  const pair = await rsaKey()
  signingKey = pair.privateKey
  otherKey = (await rsaKey()).privateKey
  const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' }

  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      expect(url).toBe(`https://${TEAM}/cdn-cgi/access/certs`)

      return new Response(JSON.stringify({ keys: [jwk] }))
    }),
  )
})

afterEach(() => vi.clearAllMocks())

describe('accessAuth', () => {
  it('signs in the matching user from the Access header', async () => {
    const user = await run({ headers: { 'Cf-Access-Jwt-Assertion': await token({}) } })
    expect(user).toMatchObject({ userId: 'u1', role: 'admin' })
  })

  it('accepts the CF_Authorization cookie', async () => {
    const user = await run({ headers: { Cookie: `a=b; CF_Authorization=${await token({})}` } })
    expect(user?.userId).toBe('u1')
  })

  it.each([
    ['another audience', { aud: ['other'] }],
    ['another issuer', { iss: 'https://evil.cloudflareaccess.com' }],
    ['an expired token', { exp: Math.floor(Date.now() / 1000) - 1 }],
    ['an unknown email', { email: 'someone@else.com' }],
  ])('rejects %s', async (_, claims) => {
    expect(await run({ headers: { 'Cf-Access-Jwt-Assertion': await token(claims) } })).toBeUndefined()
  })

  it('rejects a token signed by another key', async () => {
    expect(await run({ headers: { 'Cf-Access-Jwt-Assertion': await token({}, otherKey) } })).toBeUndefined()
  })

  it('rejects a tampered payload', async () => {
    const [h, , s] = (await token({})).split('.')
    const forged = `${h}.${b64url(JSON.stringify({ aud: [AUD], iss: `https://${TEAM}`, email: ADMIN.email, exp: 9e9 }))}.${s}`
    expect(await run({ headers: { 'Cf-Access-Jwt-Assertion': forged } })).toBeUndefined()
  })

  it('only authenticates writes from the same origin', async () => {
    const t = await token({})
    expect(await run({ method: 'POST', headers: { Cookie: `CF_Authorization=${t}`, Origin: 'https://evil.com' } })).toBeUndefined()
    expect(await run({ method: 'POST', headers: { Cookie: `CF_Authorization=${t}` } })).toBeUndefined()
    expect((await run({ method: 'POST', headers: { Cookie: `CF_Authorization=${t}`, Origin: ORIGIN } }))?.userId).toBe('u1')
  })

  it('does nothing until both Access variables are set', async () => {
    const headers = { 'Cf-Access-Jwt-Assertion': await token({}) }
    expect(await run({ headers, env: { DB: {}, ACCESS_TEAM_DOMAIN: TEAM } })).toBeUndefined()
  })

  it('keeps an existing SonicJS session', async () => {
    const existing = { userId: 'password-session', role: 'admin' }
    expect(await run({ headers: { 'Cf-Access-Jwt-Assertion': await token({}) }, user: existing })).toBe(existing)
  })
})
