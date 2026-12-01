import { indexing, tokenizer } from "@paradedb/drizzle-paradedb";
import { integer, pgTable, text } from "drizzle-orm/pg-core";

export const searchFixture = pgTable(
  "search_fixture",
  {
    id: integer().primaryKey(),
    title: text().notNull(),
    body: text().notNull(),
    court: text().notNull(),
  },
  (table) => [
    indexing
      .paradedbIndex("search_fixture_idx")
      .on(
        table.id,
        table.title,
        table.body,
        indexing.paradedbField(table.court, tokenizer.literal()),
      ),
  ],
);
