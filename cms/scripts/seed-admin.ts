import { bootstrapDocumentTypes, RbacService } from '@sonicjs-cms/core'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { getPlatformProxy } from 'wrangler'

const REMOTE_CONFIG = '.wrangler.remote.toml'

/**
 * Creates the initial admin user from SONIC_ADMIN_EMAIL and SONIC_ADMIN_PASSWORD
 * (loaded from .admin-credentials by `pnpm seed`).
 */

const email = process.env.SONIC_ADMIN_EMAIL
const password = process.env.SONIC_ADMIN_PASSWORD

if (!email || !password) {
  console.error('SONIC_ADMIN_EMAIL and SONIC_ADMIN_PASSWORD must be set')
  process.exit(1)
}

async function hashPassword(password: string) {
  const iterations = 100000
  const salt = new Uint8Array(16)
  crypto.getRandomValues(salt)
  const encoder = new TextEncoder()
  const keyMaterial = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  const hashBuffer = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' }, keyMaterial, 256)
  const saltHex = Array.from(salt).map(b => b.toString(16).padStart(2, '0')).join('')
  const hashHex = Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('')

  return `pbkdf2:${iterations}:${saltHex}:${hashHex}`
}

// `--remote` seeds the deployed D1 database through a temporary config that marks it remote.
async function platform() {
  if (!process.argv.includes('--remote')) return getPlatformProxy()
  const config = readFileSync('wrangler.toml', 'utf8').replace('binding = "DB"', 'binding = "DB"\nremote = true')
  writeFileSync(REMOTE_CONFIG, config)

  return getPlatformProxy({ configPath: REMOTE_CONFIG, remoteBindings: true })
}

async function seed() {
  const { env, dispose } = await platform()

  if (!env?.DB) {
    console.error('❌ Error: DB binding not found. Run migrations first: npm run db:migrate:local')
    process.exit(1)
  }

  try {
    // Check if admin user already exists
    const existing = await env.DB.prepare('SELECT id FROM auth_user WHERE email = ?').bind(email).first()

    if (existing) {
      console.log('✓ Admin user already exists')
      await dispose()

      return
    }

    const passwordHash = await hashPassword(password)
    const nowMs = Date.now()
    const odid = `admin-${nowMs}-${Math.random().toString(36).substr(2, 9)}`

    await env.DB.batch([
      env.DB.prepare(
        'INSERT INTO auth_user (id, email, first_name, last_name, role, is_active, created_at, updated_at, name) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
      ).bind(odid, email, 'Admin', 'User', 'admin', 1, nowMs, nowMs, 'Admin User'),
      env.DB.prepare(
        'INSERT INTO auth_account (id, user_id, account_id, provider_id, password, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      ).bind(crypto.randomUUID(), odid, odid, 'credential', passwordHash, nowMs, nowMs),
    ])

    await bootstrapDocumentTypes(env.DB)
    const rbac = new RbacService(env.DB)
    await rbac.ensureSystemRbacSeed()
    await rbac.addUserRoleByName(odid, 'admin')

    console.log('✓ Admin user created successfully')
    console.log(`  Email: ${email}`)
    console.log(`  Role: admin`)
  } catch (error) {
    console.error('❌ Error creating admin user:', error)
    await dispose()
    process.exit(1)
  }

  await dispose()
}

seed()
  .finally(() => rmSync(REMOTE_CONFIG, { force: true }))
  .then(() => {
    console.log('✓ Seeding complete')
    process.exit(0)
  })
  .catch((error) => {
    console.error('❌ Seeding failed:', error)
    process.exit(1)
  })
