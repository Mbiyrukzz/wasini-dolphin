import type { Schema, AlterTableBuilder, CreateTableBuilder } from '@tylix/shared'

export const up = async (schema: Schema) => {
  await schema.alterTable('bookings', (table: AlterTableBuilder) => {
    // Guests can book without an account.
    table.integer('user_id').nullable().change()
    table.string('guest_name', 120)
    table.string('guest_email', 190).index()
    table.string('package_name_sw', 120)
    table.string('locale', 5).notNullable().default('en')
    table.integer('reminded').notNullable().default(0)
  })
  // What staff edit on /staff/settings, one JSON value per name.
  await schema.createTable('settings', (table: CreateTableBuilder) => {
    table.increments('id')
    table.string('name', 60).notNullable().unique()
    table.longText('value').notNullable()
    table.timestamps()
  })
  await schema.createTable('payments', (table: CreateTableBuilder) => {
    table.increments('id')
    table.integer('booking_id').notNullable().index()
    table.integer('amount').notNullable()
    table.string('phone', 20).notNullable()
    table.string('asked_at', 30).notNullable()
    table.string('checkout_id', 120).unique()
    table.string('status', 20).notNullable().default('pending').index()
    table.string('receipt', 40)
    table.string('detail', 250)
    table.timestamps()
  })
}

export const down = async (schema: Schema) => {
  await schema.dropTable('payments')
  await schema.dropTable('settings')
  // user_id stays nullable: guest bookings have no account to point to.
  await schema.alterTable('bookings', (table: AlterTableBuilder) => {
    table.dropIndex(['guest_email'])
    table.dropColumn('guest_name')
    table.dropColumn('guest_email')
    table.dropColumn('package_name_sw')
    table.dropColumn('locale')
    table.dropColumn('reminded')
  })
}
