import type { Schema, AlterTableBuilder } from '@tylix/shared'

export const up = async (schema: Schema) => {
  await schema.alterTable('bookings', (table: AlterTableBuilder) => {
    // What the price is made of, as JSON, for trips with park tickets, dives
    // or lunch on top. See app/services/PriceLines.ts.
    table.text('price_lines')
  })
}

export const down = async (schema: Schema) => {
  await schema.alterTable('bookings', (table: AlterTableBuilder) => {
    table.dropColumn('price_lines')
  })
}
