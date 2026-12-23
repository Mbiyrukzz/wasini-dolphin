import type { Schema, AlterTableBuilder, CreateTableBuilder } from '@tylix/shared'

export const up = async (schema: Schema) => {
  await schema.alterTable('bookings', (table: AlterTableBuilder) => {
    // 'web', or 'staff' for one taken by phone or in person.
    table.string('source', 10).notNullable().default('web')
    table.integer('resident').notNullable().default(0)
    table.integer('thanked').notNullable().default(0)
  })
  await schema.alterTable('payments', (table: AlterTableBuilder) => {
    table.string('method', 20).notNullable().default('mpesa')
    table.string('phone', 20).nullable().change()
  })
  await schema.createTable('closed_days', (table: CreateTableBuilder) => {
    table.increments('id')
    table.string('day', 10).notNullable().unique()
    table.string('reason', 200)
    table.timestamps()
  })
}

export const down = async (schema: Schema) => {
  await schema.dropTable('closed_days')
  // payments.phone stays nullable: cash has no phone number.
  await schema.alterTable('payments', (table: AlterTableBuilder) => {
    table.dropColumn('method')
  })
  await schema.alterTable('bookings', (table: AlterTableBuilder) => {
    table.dropColumn('source')
    table.dropColumn('resident')
    table.dropColumn('thanked')
  })
}
