import { createSonicJSApp, registerCollections } from '@sonicjs-cms/core'
import type { SonicJSConfig } from '@sonicjs-cms/core'

import { accessAuth, accessEnabled } from './access-auth'
import blog from './collections/blog.collection'
import galleries from './collections/galleries.collection'
import projects from './collections/projects.collection'
import siteMeta from './collections/site-meta.collection'

registerCollections([projects, blog, galleries, siteMeta])

const config: SonicJSConfig = {
  plugins: { register: [] },
  middleware: { afterAuth: [accessAuth()] },
}

const app = createSonicJSApp(config)

// Single-admin CMS: self-registration stays closed. SonicJS 3.0.1 reads the registration
// toggle from a table that no longer exists and treats the error as "enabled".
const SIGN_UP_PATH = /^\/auth\/(register|sign-up)(\/|$)/

export default {
  fetch(request: Request, env: Parameters<typeof app.fetch>[1], ctx: ExecutionContext) {
    const { pathname } = new URL(request.url)

    if (SIGN_UP_PATH.test(pathname)) {
      return new Response('Not Found', { status: 404 })
    }

    // With Cloudflare Access in front, sign-in happens at Access: skip SonicJS's login page and
    // end the Access session on logout.
    if (accessEnabled(env as Record<string, unknown>) && request.method === 'GET') {
      if (pathname === '/auth/login') return Response.redirect(new URL('/admin', request.url).href, 302)

      if (pathname === '/auth/logout') {
        return Response.redirect(new URL('/cdn-cgi/access/logout', request.url).href, 302)
      }
    }

    return app.fetch(request, env, ctx)
  },
}
