import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`PRAGMA foreign_keys=OFF;`)
  await db.run(sql`CREATE TABLE \`__new_listings\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`seller_id\` integer NOT NULL,
  	\`title\` text NOT NULL,
  	\`description\` text,
  	\`price\` numeric,
  	\`condition\` text,
  	\`category_id\` integer,
  	\`serial_number\` text,
  	\`ownership_notes\` text,
  	\`status\` text DEFAULT 'DRAFT' NOT NULL,
  	\`availability\` text DEFAULT 'ACTIVE' NOT NULL,
  	\`rejection_reason\` text,
  	\`info_request_message\` text,
  	\`approved_at\` text,
  	\`submitted_at\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`seller_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`category_id\`) REFERENCES \`categories\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`INSERT INTO \`__new_listings\`("id", "seller_id", "title", "description", "price", "condition", "category_id", "serial_number", "ownership_notes", "status", "availability", "rejection_reason", "info_request_message", "approved_at", "submitted_at", "updated_at", "created_at") SELECT "id", "seller_id", "title", "description", "price", "condition", "category_id", "serial_number", "ownership_notes", "status", "availability", "rejection_reason", "info_request_message", "approved_at", "submitted_at", "updated_at", "created_at" FROM \`listings\`;`)
  await db.run(sql`DROP TABLE \`listings\`;`)
  await db.run(sql`ALTER TABLE \`__new_listings\` RENAME TO \`listings\`;`)
  await db.run(sql`PRAGMA foreign_keys=ON;`)
  await db.run(sql`CREATE INDEX \`listings_seller_idx\` ON \`listings\` (\`seller_id\`);`)
  await db.run(sql`CREATE INDEX \`listings_title_idx\` ON \`listings\` (\`title\`);`)
  await db.run(sql`CREATE INDEX \`listings_price_idx\` ON \`listings\` (\`price\`);`)
  await db.run(sql`CREATE INDEX \`listings_condition_idx\` ON \`listings\` (\`condition\`);`)
  await db.run(sql`CREATE INDEX \`listings_category_idx\` ON \`listings\` (\`category_id\`);`)
  await db.run(sql`CREATE INDEX \`listings_status_idx\` ON \`listings\` (\`status\`);`)
  await db.run(sql`CREATE INDEX \`listings_availability_idx\` ON \`listings\` (\`availability\`);`)
  await db.run(sql`CREATE INDEX \`listings_approved_at_idx\` ON \`listings\` (\`approved_at\`);`)
  await db.run(sql`CREATE INDEX \`listings_submitted_at_idx\` ON \`listings\` (\`submitted_at\`);`)
  await db.run(sql`CREATE INDEX \`listings_updated_at_idx\` ON \`listings\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`listings_created_at_idx\` ON \`listings\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`status_availability_createdAt_idx\` ON \`listings\` (\`status\`,\`availability\`,\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`category_status_idx\` ON \`listings\` (\`category_id\`,\`status\`);`)
  await db.run(sql`CREATE INDEX \`seller_status_idx\` ON \`listings\` (\`seller_id\`,\`status\`);`)
  await db.run(sql`ALTER TABLE \`listing_revisions\` ADD \`proposed_photo_ids\` text;`)
  await db.run(sql`ALTER TABLE \`listing_revisions\` ADD \`proposed_evidence_ids\` text;`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`PRAGMA foreign_keys=OFF;`)
  await db.run(sql`CREATE TABLE \`__new_listings\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`seller_id\` integer NOT NULL,
  	\`title\` text NOT NULL,
  	\`description\` text NOT NULL,
  	\`price\` numeric NOT NULL,
  	\`condition\` text NOT NULL,
  	\`category_id\` integer NOT NULL,
  	\`serial_number\` text,
  	\`ownership_notes\` text,
  	\`status\` text DEFAULT 'DRAFT' NOT NULL,
  	\`availability\` text DEFAULT 'ACTIVE' NOT NULL,
  	\`rejection_reason\` text,
  	\`info_request_message\` text,
  	\`approved_at\` text,
  	\`submitted_at\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`seller_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`category_id\`) REFERENCES \`categories\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`INSERT INTO \`__new_listings\`("id", "seller_id", "title", "description", "price", "condition", "category_id", "serial_number", "ownership_notes", "status", "availability", "rejection_reason", "info_request_message", "approved_at", "submitted_at", "updated_at", "created_at") SELECT "id", "seller_id", "title", "description", "price", "condition", "category_id", "serial_number", "ownership_notes", "status", "availability", "rejection_reason", "info_request_message", "approved_at", "submitted_at", "updated_at", "created_at" FROM \`listings\`;`)
  await db.run(sql`DROP TABLE \`listings\`;`)
  await db.run(sql`ALTER TABLE \`__new_listings\` RENAME TO \`listings\`;`)
  await db.run(sql`PRAGMA foreign_keys=ON;`)
  await db.run(sql`CREATE INDEX \`listings_seller_idx\` ON \`listings\` (\`seller_id\`);`)
  await db.run(sql`CREATE INDEX \`listings_title_idx\` ON \`listings\` (\`title\`);`)
  await db.run(sql`CREATE INDEX \`listings_price_idx\` ON \`listings\` (\`price\`);`)
  await db.run(sql`CREATE INDEX \`listings_condition_idx\` ON \`listings\` (\`condition\`);`)
  await db.run(sql`CREATE INDEX \`listings_category_idx\` ON \`listings\` (\`category_id\`);`)
  await db.run(sql`CREATE INDEX \`listings_status_idx\` ON \`listings\` (\`status\`);`)
  await db.run(sql`CREATE INDEX \`listings_availability_idx\` ON \`listings\` (\`availability\`);`)
  await db.run(sql`CREATE INDEX \`listings_approved_at_idx\` ON \`listings\` (\`approved_at\`);`)
  await db.run(sql`CREATE INDEX \`listings_submitted_at_idx\` ON \`listings\` (\`submitted_at\`);`)
  await db.run(sql`CREATE INDEX \`listings_updated_at_idx\` ON \`listings\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`listings_created_at_idx\` ON \`listings\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`status_availability_createdAt_idx\` ON \`listings\` (\`status\`,\`availability\`,\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`category_status_idx\` ON \`listings\` (\`category_id\`,\`status\`);`)
  await db.run(sql`CREATE INDEX \`seller_status_idx\` ON \`listings\` (\`seller_id\`,\`status\`);`)
  await db.run(sql`ALTER TABLE \`listing_revisions\` DROP COLUMN \`proposed_photo_ids\`;`)
  await db.run(sql`ALTER TABLE \`listing_revisions\` DROP COLUMN \`proposed_evidence_ids\`;`)
}
