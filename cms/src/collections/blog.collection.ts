import type { CollectionConfig } from '@sonicjs-cms/core'

export default {
  name: 'blog',
  displayName: 'Blog',
  slug: 'blog',
  description: 'Blog posts',
  icon: '📝',
  schema: {
    type: 'object',
    properties: {
      title: { type: 'string', title: 'Title', required: true, maxLength: 200 },
      slug: { type: 'slug', title: 'Slug', required: true, maxLength: 200 },
      excerpt: { type: 'textarea', title: 'Excerpt', required: true },
      body: { type: 'textarea', title: 'Body (Markdown)', required: true },
      tags: { type: 'array', title: 'Tags', items: { type: 'string' } },
      header_image: { type: 'media', title: 'Header image' },
      published_at: { type: 'datetime', title: 'Published at', required: true },
      edited_at: { type: 'datetime', title: 'Last edited at' },
    },
    required: ['title', 'slug', 'excerpt', 'body', 'published_at'],
  },
  listFields: ['title', 'published_at', 'status'],
  searchFields: ['title', 'excerpt'],
  defaultSort: 'createdAt',
  defaultSortOrder: 'desc',
  managed: true,
  isActive: true,
  access: { public: ['read'] },
  cache: { enabled: true, ttl: 60 },
} satisfies CollectionConfig
