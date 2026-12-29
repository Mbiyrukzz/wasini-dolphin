import type { Schema, AlterTableBuilder, CreateTableBuilder } from '@tylix/shared'

export const up = async (schema: Schema) => {
  await schema.alterTable('bookings', (table: AlterTableBuilder) => {
    // What a foreign guest was quoted, in US dollars.
    table.integer('quote_usd')
  })
  // Sent with the form on /contact.
  await schema.createTable('messages', (table: CreateTableBuilder) => {
    table.increments('id')
    table.string('name', 120).notNullable()
    table.string('email', 190).notNullable()
    table.string('phone', 40)
    table.text('body').notNullable()
    table.string('locale', 5).notNullable().default('en')
    table.integer('answered').notNullable().default(0)
    table.timestamps()
  })
  // Sent with the form on /reviews. Shown once staff publish them.
  await schema.createTable('guest_reviews', (table: CreateTableBuilder) => {
    table.increments('id')
    table.string('name', 120).notNullable()
    table.string('email', 190).notNullable()
    table.integer('rating').notNullable()
    table.text('body').notNullable()
    table.string('locale', 5).notNullable().default('en')
    table.integer('published').notNullable().default(0).index()
    table.timestamps()
  })
}

export const down = async (schema: Schema) => {
  await schema.dropTable('guest_reviews')
  await schema.dropTable('messages')
  await schema.alterTable('bookings', (table: AlterTableBuilder) => {
    table.dropColumn('quote_usd')
  })
}
