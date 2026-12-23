import type { Schema, AlterTableBuilder } from '@tylix/shared'

export const up = async (schema: Schema) => {
  await schema.alterTable('bookings', (table: AlterTableBuilder) => {
    table.text('staff_note')
  })
}

export const down = async (schema: Schema) => {
  await schema.alterTable('bookings', (table: AlterTableBuilder) => {
    table.dropColumn('staff_note')
  })
}
