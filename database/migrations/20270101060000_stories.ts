import type { Schema, AlterTableBuilder } from '@tylix/shared'

// The posts table came with the starter and was never used. It now holds
// the stories staff write for /stories.
export const up = async (schema: Schema) => {
  await schema.alterTable('posts', (table: AlterTableBuilder) => {
    // The address: /stories/<slug>
    table.string('slug', 140).unique()
    table.string('title_sw')
    table.text('body_sw')
    table.string('cover_alt')
    table.string('cover_alt_sw')
    table.integer('published').notNullable().default(0).index()
    // YYYY-MM-DD, the day it first went onto the site.
    table.string('published_on', 10)
  })
}

export const down = async (schema: Schema) => {
  await schema.alterTable('posts', (table: AlterTableBuilder) => {
    table.dropUnique('posts_slug_unique')
    table.dropIndex('posts_published_index')
  })
  await schema.alterTable('posts', (table: AlterTableBuilder) => {
    table.dropColumns('slug', 'title_sw', 'body_sw', 'cover_alt', 'cover_alt_sw', 'published', 'published_on')
  })
}
