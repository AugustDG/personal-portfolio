/**
 * Copies the portfolio content from Directus into this SonicJS instance.
 *
 * Usage: pnpm migrate:directus <cms-url>
 *
 * Safe to re-run: content is upserted by slug, and uploaded files are recorded in
 * scripts/.migration-state.<host>.json so they are not uploaded twice.
 * Media values are stored as `/files/<r2-key>`, the same format the admin media picker writes.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const DIRECTUS = 'https://directus.augustopinheiro.com'
const USER_AGENT = 'portfolio-migration/1.0'

const cmsUrl = process.argv[2]?.replace(/\/$/, '')
const email = process.env.SONIC_ADMIN_EMAIL
const password = process.env.SONIC_ADMIN_PASSWORD

if (!cmsUrl || !email || !password) {
  console.error('Usage: pnpm migrate:directus <cms-url> (credentials come from .admin-credentials)')
  process.exit(1)
}

const statePath = join(import.meta.dirname, `.migration-state.${new URL(cmsUrl).host.replace(/[^a-z0-9.-]/gi, '_')}.json`)
const state: { files: Record<string, string> } = existsSync(statePath)
  ? JSON.parse(readFileSync(statePath, 'utf8'))
  : { files: {} }
const saveState = () => writeFileSync(statePath, JSON.stringify(state, null, 2) + '\n')

type Json = Record<string, any>

async function directus<T = Json[]>(path: string): Promise<T> {
  const res = await fetch(`${DIRECTUS}${path}`, { headers: { 'User-Agent': USER_AGENT } })

  if (!res.ok) throw new Error(`Directus ${path}: ${res.status}`)

  return (await res.json()).data as T
}

let token = ''

async function cms(method: string, path: string, body?: Json | FormData): Promise<any> {
  const isForm = body instanceof FormData
  const res = await fetch(`${cmsUrl}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body && !isForm ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  })
  const text = await res.text()

  if (!res.ok) throw new Error(`CMS ${method} ${path}: ${res.status} ${text.slice(0, 300)}`)

  return text ? JSON.parse(text) : null
}

const filesMeta = new Map<string, Json>()

/** Uploads a Directus file (original, untransformed) once and returns its `/files/<key>` path. */
async function migrateFile(fileId: string | null | undefined, folder: string): Promise<string | undefined> {
  if (!fileId) return undefined

  if (state.files[fileId]) return state.files[fileId]
  const meta = filesMeta.get(fileId)

  if (!meta) throw new Error(`Directus file ${fileId} not found`)
  const res = await fetch(`${DIRECTUS}/assets/${fileId}`, { headers: { 'User-Agent': USER_AGENT } })

  if (!res.ok) throw new Error(`Download ${fileId}: ${res.status}`)
  const form = new FormData()
  form.append('file', new Blob([await res.arrayBuffer()], { type: meta.type }), meta.filename_download)
  form.append('folder', folder)
  const { file } = await cms('POST', '/api/media/upload', form)
  state.files[fileId] = `/files/${file.r2_key}`
  saveState()
  console.log(`  uploaded ${meta.filename_download} -> ${state.files[fileId]}`)

  return state.files[fileId]
}

/** Rewrites absolute Directus asset URLs inside markdown/HTML bodies. */
async function migrateBody(body: string | null | undefined, folder: string): Promise<string> {
  if (!body) return ''
  const pattern = /https?:\/\/directus\.augustopinheiro\.com\/assets\/([0-9a-f-]{36})(\?[^)"'\s]*)?/g
  const ids = [...new Set([...body.matchAll(pattern)].map((m) => m[1]))]

  for (const id of ids) await migrateFile(id, folder)

  return body.replace(pattern, (_, id: string) => state.files[id])
}

const existingBySlug = new Map<string, Map<string, string>>()

async function loadExisting(collection: string) {
  const { data } = await cms('GET', `/api/${collection}?limit=100`)
  existingBySlug.set(collection, new Map(data.map((d: Json) => [d.data?.slug ?? d.slug, d.id])))
}

async function upsert(collection: string, data: Json) {
  const payload = { title: data.title, slug: data.slug, status: 'published', data }
  const id = existingBySlug.get(collection)?.get(data.slug)

  if (id) await cms('PUT', `/api/${collection}/${id}`, payload)
  else await cms('POST', `/api/${collection}`, payload)
  console.log(`  ${id ? 'updated' : 'created'} ${collection}/${data.slug}`)
}

const dateOnly = (v?: string | null) => (v ? v.slice(0, 10) : undefined)
const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string' && x) : [])

async function main() {
  const login = await fetch(`${cmsUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  })

  if (!login.ok) throw new Error(`Login failed: ${login.status}`)
  token = (await login.json()).token

  for (const f of await directus('/files?limit=-1&fields=id,filename_download,type')) filesMeta.set(f.id, f)
  const images = new Map((await directus('/items/images?limit=-1&fields=id,src,description')).map((i) => [i.id, i]))
  const imageFile = (imageId?: string | null) => (imageId ? images.get(imageId)?.src : undefined)

  for (const c of ['projects', 'blog', 'galleries', 'site-meta']) await loadExisting(c)

  console.log('projects')

  for (const p of await directus('/items/projects?limit=-1')) {
    await upsert('projects', {
      title: p.title,
      slug: p.slug,
      description: p.description ?? '',
      body: await migrateBody(p.body, 'projects'),
      featured: !!p.featured,
      started_at: dateOnly(p.started_at),
      ended_at: dateOnly(p.ended_at),
      tools: strings(p.tools),
      tags: strings(p.tags),
      collaborators: strings(p.collaborators),
      header_image: await migrateFile(imageFile(p.header_image), 'projects'),
      live_url: p.live_url ?? undefined,
      github_url: p.github_url ?? undefined,
    })
  }

  console.log('blog')

  for (const b of await directus('/items/blog?limit=-1')) {
    await upsert('blog', {
      title: b.title,
      slug: b.slug,
      excerpt: b.excerpt ?? '',
      body: await migrateBody(b.body, 'blog'),
      tags: strings(b.tags),
      header_image: await migrateFile(imageFile(b.header_image), 'blog'),
      published_at: b.published_at,
      edited_at: b.updated_at ?? undefined,
    })
  }

  console.log('galleries')

  for (const g of await directus('/items/galleries?limit=-1&fields=*,images.id,images.images_id')) {
    const links = [...(g.images ?? [])].filter((l: Json) => l.images_id).sort((a: Json, b: Json) => a.id - b.id)
    const galleryImages = []

    for (const link of links) {
      const image = images.get(link.images_id)

      if (!image) continue
      galleryImages.push({ image: await migrateFile(image.src, `galleries/${g.slug}`), description: image.description ?? '' })
    }
    await upsert('galleries', {
      title: g.title,
      slug: g.slug,
      description: g.description ?? '',
      tags: strings(g.tags),
      images: galleryImages,
      edited_at: g.updated_at ?? undefined,
    })
  }

  console.log('site meta')
  const site = await directus<Json>('/items/site_meta')
  await upsert('site-meta', {
    title: 'Site',
    slug: 'site',
    intro: site.intro ?? '',
    socials: (site.socials ?? []).map((s: Json) => ({ label: s.label, url: s.url })),
    profile_image: await migrateFile(imageFile(site.profile_image), 'site'),
  })

  console.log(`done: ${Object.keys(state.files).length} files tracked in ${statePath}`)
}

main().catch((e) => {
  console.error(e)
  process.exit(1)
})
