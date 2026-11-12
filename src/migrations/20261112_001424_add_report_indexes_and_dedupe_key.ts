import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`PRAGMA foreign_keys=OFF;`)
  await db.run(sql`CREATE TABLE \`__new_users\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`full_name\` text NOT NULL,
  	\`display_name\` text NOT NULL,
  	\`email\` text NOT NULL,
  	\`phone\` text NOT NULL,
  	\`password_hash\` text NOT NULL,
  	\`role\` text DEFAULT 'USER' NOT NULL,
  	\`account_status\` text DEFAULT 'PENDING' NOT NULL,
  	\`email_verified_at\` text,
  	\`phone_verified_at\` text,
  	\`verified_at\` text,
  	\`suspension_reason\` text,
  	\`avatar_id\` integer,
  	\`bio\` text,
  	\`city\` text,
  	\`show_city\` integer DEFAULT false,
  	\`failed_login_count\` numeric DEFAULT 0 NOT NULL,
  	\`locked_until\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`avatar_id\`) REFERENCES \`stored_files\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`INSERT INTO \`__new_users\`("id", "full_name", "display_name", "email", "phone", "password_hash", "role", "account_status", "email_verified_at", "phone_verified_at", "verified_at", "suspension_reason", "avatar_id", "bio", "city", "show_city", "failed_login_count", "locked_until", "updated_at", "created_at") SELECT "id", "full_name", "display_name", "email", "phone", "password_hash", "role", "account_status", "email_verified_at", "phone_verified_at", "verified_at", "suspension_reason", "avatar_id", "bio", "city", "show_city", "failed_login_count", "locked_until", "updated_at", "created_at" FROM \`users\`;`)
  await db.run(sql`DROP TABLE \`users\`;`)
  await db.run(sql`ALTER TABLE \`__new_users\` RENAME TO \`users\`;`)
  await db.run(sql`PRAGMA foreign_keys=ON;`)
  await db.run(sql`CREATE UNIQUE INDEX \`users_email_idx\` ON \`users\` (\`email\`);`)
  await db.run(sql`CREATE UNIQUE INDEX \`users_phone_idx\` ON \`users\` (\`phone\`);`)
  await db.run(sql`CREATE INDEX \`users_role_idx\` ON \`users\` (\`role\`);`)
  await db.run(sql`CREATE INDEX \`users_account_status_idx\` ON \`users\` (\`account_status\`);`)
  await db.run(sql`CREATE INDEX \`users_avatar_idx\` ON \`users\` (\`avatar_id\`);`)
  await db.run(sql`CREATE INDEX \`users_city_idx\` ON \`users\` (\`city\`);`)
  await db.run(sql`CREATE INDEX \`users_updated_at_idx\` ON \`users\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`users_created_at_idx\` ON \`users\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`role_accountStatus_idx\` ON \`users\` (\`role\`,\`account_status\`);`)
  await db.run(sql`CREATE INDEX \`accountStatus_createdAt_idx\` ON \`users\` (\`account_status\`,\`created_at\`);`)
  await db.run(sql`ALTER TABLE \`reports\` ADD \`active_unique_key\` text;`)
  await db.run(sql`CREATE UNIQUE INDEX \`reports_active_unique_key_idx\` ON \`reports\` (\`active_unique_key\`);`)
  await db.run(sql`CREATE INDEX \`reporter_status_idx\` ON \`reports\` (\`reporter_id\`,\`status\`);`)
  await db.run(sql`CREATE INDEX \`targetListing_status_idx\` ON \`reports\` (\`target_listing_id\`,\`status\`);`)
  await db.run(sql`CREATE INDEX \`targetUser_status_idx\` ON \`reports\` (\`target_user_id\`,\`status\`);`)
  await db.run(sql`CREATE INDEX \`targetConversation_status_idx\` ON \`reports\` (\`target_conversation_id\`,\`status\`);`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP INDEX \`reports_active_unique_key_idx\`;`)
  await db.run(sql`DROP INDEX \`reporter_status_idx\`;`)
  await db.run(sql`DROP INDEX \`targetListing_status_idx\`;`)
  await db.run(sql`DROP INDEX \`targetUser_status_idx\`;`)
  await db.run(sql`DROP INDEX \`targetConversation_status_idx\`;`)
  await db.run(sql`ALTER TABLE \`reports\` DROP COLUMN \`active_unique_key\`;`)
  await db.run(sql`PRAGMA foreign_keys=OFF;`)
  await db.run(sql`CREATE TABLE \`__new_users\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`full_name\` text NOT NULL,
  	\`display_name\` text NOT NULL,
  	\`email\` text NOT NULL,
  	\`phone\` text NOT NULL,
  	\`password_hash\` text NOT NULL,
  	\`role\` text DEFAULT 'USER' NOT NULL,
  	\`account_status\` text DEFAULT 'PENDING' NOT NULL,
  	\`email_verified_at\` text,
  	\`phone_verified_at\` text,
  	\`verified_at\` text,
  	\`suspension_reason\` text,
  	\`avatar_id\` integer,
  	\`bio\` text,
  	\`city\` text,
  	\`show_city\` integer DEFAULT false NOT NULL,
  	\`failed_login_count\` numeric DEFAULT 0 NOT NULL,
  	\`locked_until\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`avatar_id\`) REFERENCES \`stored_files\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`INSERT INTO \`__new_users\`("id", "full_name", "display_name", "email", "phone", "password_hash", "role", "account_status", "email_verified_at", "phone_verified_at", "verified_at", "suspension_reason", "avatar_id", "bio", "city", "show_city", "failed_login_count", "locked_until", "updated_at", "created_at") SELECT "id", "full_name", "display_name", "email", "phone", "password_hash", "role", "account_status", "email_verified_at", "phone_verified_at", "verified_at", "suspension_reason", "avatar_id", "bio", "city", "show_city", "failed_login_count", "locked_until", "updated_at", "created_at" FROM \`users\`;`)
  await db.run(sql`DROP TABLE \`users\`;`)
  await db.run(sql`ALTER TABLE \`__new_users\` RENAME TO \`users\`;`)
  await db.run(sql`PRAGMA foreign_keys=ON;`)
  await db.run(sql`CREATE UNIQUE INDEX \`users_email_idx\` ON \`users\` (\`email\`);`)
  await db.run(sql`CREATE UNIQUE INDEX \`users_phone_idx\` ON \`users\` (\`phone\`);`)
  await db.run(sql`CREATE INDEX \`users_role_idx\` ON \`users\` (\`role\`);`)
  await db.run(sql`CREATE INDEX \`users_account_status_idx\` ON \`users\` (\`account_status\`);`)
  await db.run(sql`CREATE INDEX \`users_avatar_idx\` ON \`users\` (\`avatar_id\`);`)
  await db.run(sql`CREATE INDEX \`users_city_idx\` ON \`users\` (\`city\`);`)
  await db.run(sql`CREATE INDEX \`users_updated_at_idx\` ON \`users\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`users_created_at_idx\` ON \`users\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`role_accountStatus_idx\` ON \`users\` (\`role\`,\`account_status\`);`)
  await db.run(sql`CREATE INDEX \`accountStatus_createdAt_idx\` ON \`users\` (\`account_status\`,\`created_at\`);`)
}
