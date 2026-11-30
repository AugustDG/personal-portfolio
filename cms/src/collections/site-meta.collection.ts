import type { CollectionConfig } from '@sonicjs-cms/core'

export default {
  name: 'site_meta',
  displayName: 'Site',
  slug: 'site-meta',
  description: 'Home page intro, socials and profile picture. Keep a single entry.',
  icon: '🏠',
  schema: {
    type: 'object',
    properties: {
      title: { type: 'string', title: 'Internal title', default: 'Site' },
      intro: { type: 'textarea', title: 'Intro (Markdown)', required: true },
      socials: {
        type: 'array',
        title: 'Socials',
        itemTitle: 'Link',
        items: {
          type: 'object',
          properties: {
            label: { type: 'string', title: 'Label', required: true },
            url: { type: 'url', title: 'URL', required: true },
          },
        },
      },
      profile_image: { type: 'media', title: 'Profile image' },
    },
    required: ['intro'],
  },
  listFields: ['title', 'status'],
  managed: true,
  isActive: true,
  access: { public: ['read'] },
  cache: { enabled: true, ttl: 60 },
} satisfies CollectionConfig
