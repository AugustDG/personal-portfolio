# portfolio-cms

SonicJS CMS for [augustopinheiro.com](https://augustopinheiro.com), deployed as a Cloudflare Worker at https://cms.augustopinheiro.com (admin at `/admin`).

- Content: D1 `portfolio-cms-db`
- Media: R2 `portfolio-cms-media`, served at `/files/<key>` and resized with Cloudflare Image Transformations (`/cdn-cgi/image/width=…,quality=…,format=auto/files/<key>`)
- Cache: KV `CACHE_KV`
- Collections (`src/collections/`): `projects`, `blog`, `galleries`, `site-meta`, all publicly readable at `/api/<collection>`

Self-registration is closed in `src/index.ts`; the admin account is the only user.

## Setup

Wrangler uses the `personal` auth profile bound to this directory. Unset the work credentials first:

```sh
unset CLOUDFLARE_API_TOKEN CLOUDFLARE_ACCOUNT_ID
pnpm install
```

`.admin-credentials` (gitignored) holds `SONIC_ADMIN_EMAIL` and `SONIC_ADMIN_PASSWORD`. `.dev.vars` holds the local `BETTER_AUTH_SECRET`, `JWT_SECRET`, `ENVIRONMENT` and `BETTER_AUTH_URL`. Production secrets are Worker secrets.

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | Local Worker on http://127.0.0.1:8799 with local D1/R2 |
| `pnpm db:migrate:local` / `pnpm db:migrate --remote` | Apply SonicJS migrations |
| `pnpm seed` | Create the admin user in the local D1 |
| `pnpm deploy` | Deploy the Worker |
| `pnpm migrate:directus <cms-url>` | Copy content and media from Directus; upserts by slug and skips files already uploaded |
