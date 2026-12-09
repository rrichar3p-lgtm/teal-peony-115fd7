CREATE TABLE "categories" (
	"id" text PRIMARY KEY,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"position" integer DEFAULT 100 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "products" (
	"id" text PRIMARY KEY,
	"size_id" text NOT NULL,
	"title" text NOT NULL,
	"retail" integer NOT NULL,
	"wholesale" integer NOT NULL,
	"image_key" text NOT NULL,
	"image_store" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"deleted_at" timestamp with time zone,
	CONSTRAINT "products_valid_prices" CHECK ("wholesale" > 0 and "retail" >= "wholesale")
);
--> statement-breakpoint
CREATE TABLE "sizes" (
	"id" text PRIMARY KEY,
	"category_id" text NOT NULL,
	"route" text NOT NULL,
	"name" text NOT NULL,
	"position" integer DEFAULT 100 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "categories_name_unique" ON "categories" (lower("name"));--> statement-breakpoint
CREATE INDEX "products_public_size_idx" ON "products" ("size_id") WHERE "deleted_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "sizes_category_route_unique" ON "sizes" ("category_id","route");--> statement-breakpoint
CREATE UNIQUE INDEX "sizes_category_name_unique" ON "sizes" ("category_id",lower("name"));--> statement-breakpoint
ALTER TABLE "products" ADD CONSTRAINT "products_size_id_sizes_id_fkey" FOREIGN KEY ("size_id") REFERENCES "sizes"("id");--> statement-breakpoint
ALTER TABLE "sizes" ADD CONSTRAINT "sizes_category_id_categories_id_fkey" FOREIGN KEY ("category_id") REFERENCES "categories"("id");
--> statement-breakpoint
INSERT INTO categories (id, name, description, position) VALUES
  ('0', 'Sábanas', 'Diseños y medidas para renovar tu cama.', 0),
  ('1', 'Cortinas', 'Estilo y decoración para cada espacio.', 1),
  ('2', 'Cobijas', 'Suavidad y comodidad para toda la familia.', 2),
  ('3', 'Almohadas', 'Descanso y comodidad.', 3),
  ('4', 'Edredones', 'Conjuntos para vestir tu habitación.', 4),
  ('5', 'Colchas españolas', 'Diseños para darle estilo a tu habitación.', 5),
  ('6', 'Toallas', 'Textiles para el cuidado diario.', 6),
  ('7', 'Bolsos escolares', 'Diseños para el regreso a clases.', 7);
--> statement-breakpoint
INSERT INTO sizes (id, category_id, route, name, position) VALUES
  ('0-0', '0', '0', '1.00 m', 0),
  ('0-1', '0', '1', '1.40 m', 1),
  ('0-2', '0', '2', '1.60 m', 2),
  ('0-3', '0', '3', '2 × 2 m', 3),
  ('1-0', '1', '0', 'Velo', 0),
  ('1-1', '1', '1', 'Jacquard', 1),
  ('1-2', '1', '2', 'Antiluz', 2),
  ('2-0', '2', '0', 'Infantiles', 0),
  ('2-1', '2', '1', 'Premium', 1),
  ('2-2', '2', '2', 'Ovejeras', 2),
  ('3-0', '3', '0', 'Ver referencias', 0),
  ('4-0', '4', '0', '1.40 m con sábana', 0),
  ('4-1', '4', '1', '1.40 m sin sábana', 1),
  ('5-0', '5', '0', '1.40 m doble faz', 0),
  ('6-0', '6', '0', 'Ver referencias', 0),
  ('7-0', '7', '0', 'Ver referencias', 0);
--> statement-breakpoint
INSERT INTO products (id, size_id, title, retail, wholesale, image_key)
SELECT 'sabana-' || ref, '0-1', 'Diseño ' || ref, 35000, 30000, '/assets/catalogo/sabana-' || ref || '.webp'
FROM (SELECT lpad(number::text, 2, '0') AS ref FROM generate_series(1, 51) AS number) AS legacy;
