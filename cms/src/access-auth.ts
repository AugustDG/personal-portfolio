import type { SonicJSConfig } from '@sonicjs-cms/core'

type Middleware = NonNullable<NonNullable<SonicJSConfig['middleware']>['afterAuth']>[number]

export interface AccessEnv {
  DB: D1Database
  /** Zero Trust team domain, e.g. `happyfir.cloudflareaccess.com`. */
  ACCESS_TEAM_DOMAIN?: string
  /** Application Audience (AUD) tag of the Access app covering this host. */
  ACCESS_AUD?: string
}

interface AccessClaims {
  aud: string | string[]
  email?: string
  exp: number
  iat?: number
  nbf?: number
  iss: string
}

interface Jwk extends JsonWebKey {
  kid: string
}

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])
const JWKS_TTL_MS = 60 * 60 * 1000

let jwksCache: { team: string; keys: Jwk[]; fetchedAt: number } | null = null

export function accessEnabled(env: Partial<AccessEnv> | undefined): env is AccessEnv & {
  ACCESS_TEAM_DOMAIN: string
  ACCESS_AUD: string
} {
  return Boolean(env?.ACCESS_TEAM_DOMAIN && env?.ACCESS_AUD)
}

/**
 * Signs requests in as the SonicJS user whose email matches a valid Cloudflare Access token.
 * Runs after SonicJS's own session and JWT checks and only fills in a missing user, so password
 * sessions keep working. Disabled until ACCESS_TEAM_DOMAIN and ACCESS_AUD are set.
 */
export function accessAuth(): Middleware {
  return async (c, next) => {
    const env = c.env as Partial<AccessEnv> | undefined

    if (!accessEnabled(env) || c.get('user')) return next()

    const token = c.req.header('Cf-Access-Jwt-Assertion') ?? readCookie(c.req.header('Cookie'), 'CF_Authorization')

    if (!token) return next()

    const claims = await verifyAccessToken(token, env.ACCESS_TEAM_DOMAIN, env.ACCESS_AUD)

    if (!claims?.email) return next()

    // SonicJS's CSRF check only covers its own auth_token cookie, so Access only authenticates
    // writes that come from this origin; anything else reaches SonicJS signed out.
    if (UNSAFE_METHODS.has(c.req.method.toUpperCase()) && !isSameOrigin(c.req.raw)) return next()

    const user = await env.DB.prepare(
      'SELECT id, email, role, is_super_admin FROM auth_user WHERE lower(email) = lower(?) AND is_active = 1',
    )
      .bind(claims.email)
      .first<{ id: string; email: string; role: string; is_super_admin: number }>()

    if (user) {
      c.set('user', {
        userId: user.id,
        email: user.email,
        role: user.role,
        isSuperAdmin: user.is_super_admin === 1,
        exp: claims.exp * 1000,
        iat: (claims.iat ?? claims.exp) * 1000,
      })
    }

    return next()
  }
}

async function verifyAccessToken(token: string, team: string, aud: string): Promise<AccessClaims | null> {
  const parts = token.split('.')

  if (parts.length !== 3) return null

  const [headerB64, payloadB64, signatureB64] = parts as [string, string, string]

  let header: { alg?: string; kid?: string }
  let claims: AccessClaims

  try {
    header = JSON.parse(decodeText(headerB64))
    claims = JSON.parse(decodeText(payloadB64))
  } catch {
    return null
  }

  if (header.alg !== 'RS256' || !header.kid) return null

  const jwk = await findKey(team, header.kid)

  if (!jwk) return null

  const key = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify'],
  )
  const valid = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    key,
    decodeBytes(signatureB64),
    new TextEncoder().encode(`${headerB64}.${payloadB64}`),
  )

  if (!valid) return null

  const now = Math.floor(Date.now() / 1000)
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud]

  if (claims.iss !== `https://${team}`) return null

  if (!audiences.includes(aud)) return null

  if (typeof claims.exp !== 'number' || claims.exp <= now) return null

  if (typeof claims.nbf === 'number' && claims.nbf > now + 60) return null

  return claims
}

async function findKey(team: string, kid: string): Promise<Jwk | undefined> {
  const fresh = jwksCache && jwksCache.team === team && Date.now() - jwksCache.fetchedAt < JWKS_TTL_MS
  let key = fresh ? jwksCache?.keys.find((k) => k.kid === kid) : undefined

  // Refetch when the cache is stale or Access has rotated to a key we haven't seen.
  if (!key) {
    const res = await fetch(`https://${team}/cdn-cgi/access/certs`)

    if (!res.ok) return undefined

    const { keys } = (await res.json()) as { keys: Jwk[] }
    jwksCache = { team, keys, fetchedAt: Date.now() }
    key = keys.find((k) => k.kid === kid)
  }

  return key
}

function isSameOrigin(request: Request): boolean {
  const own = new URL(request.url).origin
  const origin = request.headers.get('Origin')

  if (origin) return origin === own

  return request.headers.get('Sec-Fetch-Site') === 'same-origin'
}

function readCookie(header: string | undefined, name: string): string | undefined {
  for (const part of header?.split(';') ?? []) {
    const [key, ...value] = part.trim().split('=')

    if (key === name) return value.join('=')
  }

  return undefined
}

function decodeBytes(b64url: string): Uint8Array {
  const b64 = b64url.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(b64url.length / 4) * 4, '=')

  return Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0))
}

function decodeText(b64url: string): string {
  return new TextDecoder().decode(decodeBytes(b64url))
}
