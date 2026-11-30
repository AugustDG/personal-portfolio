import type { CollectionConfig } from '@sonicjs-cms/core'

export default {
  name: 'galleries',
  displayName: 'Photo galleries',
  slug: 'galleries',
  description: 'Photo galleries',
  icon: '📷',
  schema: {
    type: 'object',
    properties: {
      title: { type: 'string', title: 'Title', required: true, maxLength: 200 },
      slug: { type: 'slug', title: 'Slug', required: true, maxLength: 200 },
      description: { type: 'textarea', title: 'Description' },
      tags: { type: 'array', title: 'Tags', items: { type: 'string' } },
      images: {
        type: 'array',
        title: 'Images',
        itemTitle: 'Image',
        items: {
          type: 'object',
          properties: {
            image: { type: 'media', title: 'Image', required: true },
            description: { type: 'textarea', title: 'Description' },
          },
        },
      },
      edited_at: { type: 'datetime', title: 'Last edited at', helpText: 'Galleries are listed newest first by this date.' },
    },
    required: ['title', 'slug'],
  },
  listFields: ['title', 'edited_at', 'status'],
  searchFields: ['title', 'description'],
  defaultSort: 'createdAt',
  defaultSortOrder: 'desc',
  managed: true,
  isActive: true,
  access: { public: ['read'] },
  cache: { enabled: true, ttl: 60 },
} satisfies CollectionConfig
