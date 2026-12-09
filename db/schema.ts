import { sql } from 'drizzle-orm';
import { check, index, integer, pgTable, text, timestamp, uniqueIndex } from 'drizzle-orm/pg-core';

export const categories = pgTable('categories', {
  id: text().primaryKey(),
  name: text().notNull(),
  description: text().notNull().default(''),
  position: integer().notNull().default(100),
}, (table) => [uniqueIndex('categories_name_unique').on(sql`lower(${table.name})`)]);

export const sizes = pgTable('sizes', {
  id: text().primaryKey(),
  categoryId: text('category_id').notNull().references(() => categories.id),
  route: text().notNull(),
  name: text().notNull(),
  position: integer().notNull().default(100),
}, (table) => [
  uniqueIndex('sizes_category_route_unique').on(table.categoryId, table.route),
  uniqueIndex('sizes_category_name_unique').on(table.categoryId, sql`lower(${table.name})`),
]);

export const products = pgTable('products', {
  id: text().primaryKey(),
  sizeId: text('size_id').notNull().references(() => sizes.id),
  title: text().notNull(),
  retail: integer().notNull(),
  wholesale: integer().notNull(),
  imageKey: text('image_key').notNull(),
  imageStore: text('image_store'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
}, (table) => [
  index('products_public_size_idx').on(table.sizeId).where(sql`${table.deletedAt} is null`),
  check('products_valid_prices', sql`${table.wholesale} > 0 and ${table.retail} >= ${table.wholesale}`),
]);
