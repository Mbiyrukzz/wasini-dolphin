import type { Schema, CreateTableBuilder } from '@tylix/shared'

export const up = async (schema: Schema) => {
  await schema.createTable('bookings', (table: CreateTableBuilder) => {
    table.increments('id')
    table.integer('user_id').notNullable().index()
    table.string('reference', 20).notNullable().unique()
    table.string('package_slug', 80).notNullable()
    table.string('package_name', 120).notNullable()
    table.string('departure', 40).notNullable()
    // Kept as YYYY-MM-DD text: a calendar day has no time zone to shift it.
    table.string('trip_date', 10).notNullable().index()
    table.integer('adults').notNullable()
    table.integer('children').notNullable().default(0)
    table.string('phone', 40).notNullable()
    table.text('notes')
    table.integer('total_price')
    table.string('status', 20).notNullable().default('requested').index()
    table.timestamps()
  })
}

export const down = async (schema: Schema) => {
  await schema.dropTable('bookings')
}
