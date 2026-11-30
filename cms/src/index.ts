import { createSonicJSApp, registerCollections } from '@sonicjs-cms/core'
import type { SonicJSConfig } from '@sonicjs-cms/core'

import blog from './collections/blog.collection'
import galleries from './collections/galleries.collection'
import projects from './collections/projects.collection'
import siteMeta from './collections/site-meta.collection'

registerCollections([projects, blog, galleries, siteMeta])

const config: SonicJSConfig = {
  plugins: { register: [] },
}

const app = createSonicJSApp(config)

// Single-admin CMS: self-registration stays closed. SonicJS 3.0.1 reads the registration
// toggle from a table that no longer exists and treats the error as "enabled".
const SIGN_UP_PATH = /^\/auth\/(register|sign-up)(\/|$)/

export default {
  fetch(request: Request, env: Parameters<typeof app.fetch>[1], ctx: ExecutionContext) {
    if (SIGN_UP_PATH.test(new URL(request.url).pathname)) {
      return new Response('Not Found', { status: 404 })
    }

    return app.fetch(request, env, ctx)
  },
}
