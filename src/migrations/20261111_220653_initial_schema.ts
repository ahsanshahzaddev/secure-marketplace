import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE \`users\` (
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
  	\`failed_login_count\` numeric DEFAULT 0 NOT NULL,
  	\`locked_until\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`avatar_id\`) REFERENCES \`stored_files\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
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
  await db.run(sql`CREATE TABLE \`sessions\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`user_id\` integer NOT NULL,
  	\`token_hash\` text NOT NULL,
  	\`expires_at\` text NOT NULL,
  	\`revoked_at\` text,
  	\`ip\` text,
  	\`user_agent\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`sessions_user_idx\` ON \`sessions\` (\`user_id\`);`)
  await db.run(sql`CREATE UNIQUE INDEX \`sessions_token_hash_idx\` ON \`sessions\` (\`token_hash\`);`)
  await db.run(sql`CREATE INDEX \`sessions_expires_at_idx\` ON \`sessions\` (\`expires_at\`);`)
  await db.run(sql`CREATE INDEX \`sessions_revoked_at_idx\` ON \`sessions\` (\`revoked_at\`);`)
  await db.run(sql`CREATE INDEX \`sessions_updated_at_idx\` ON \`sessions\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`sessions_created_at_idx\` ON \`sessions\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`user_revokedAt_idx\` ON \`sessions\` (\`user_id\`,\`revoked_at\`);`)
  await db.run(sql`CREATE INDEX \`expiresAt_revokedAt_idx\` ON \`sessions\` (\`expires_at\`,\`revoked_at\`);`)
  await db.run(sql`CREATE TABLE \`one_time_tokens\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`user_id\` integer NOT NULL,
  	\`type\` text NOT NULL,
  	\`token_hash\` text NOT NULL,
  	\`expires_at\` text NOT NULL,
  	\`attempts\` numeric DEFAULT 0 NOT NULL,
  	\`used_at\` text,
  	\`metadata\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`one_time_tokens_user_idx\` ON \`one_time_tokens\` (\`user_id\`);`)
  await db.run(sql`CREATE INDEX \`one_time_tokens_type_idx\` ON \`one_time_tokens\` (\`type\`);`)
  await db.run(sql`CREATE INDEX \`one_time_tokens_token_hash_idx\` ON \`one_time_tokens\` (\`token_hash\`);`)
  await db.run(sql`CREATE INDEX \`one_time_tokens_expires_at_idx\` ON \`one_time_tokens\` (\`expires_at\`);`)
  await db.run(sql`CREATE INDEX \`one_time_tokens_updated_at_idx\` ON \`one_time_tokens\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`one_time_tokens_created_at_idx\` ON \`one_time_tokens\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`user_type_idx\` ON \`one_time_tokens\` (\`user_id\`,\`type\`);`)
  await db.run(sql`CREATE INDEX \`expiresAt_usedAt_idx\` ON \`one_time_tokens\` (\`expires_at\`,\`used_at\`);`)
  await db.run(sql`CREATE TABLE \`webauthn_credentials\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`user_id\` integer NOT NULL,
  	\`credential_id\` text NOT NULL,
  	\`public_key\` text NOT NULL,
  	\`counter\` numeric DEFAULT 0 NOT NULL,
  	\`transports\` text,
  	\`device_label\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`webauthn_credentials_user_idx\` ON \`webauthn_credentials\` (\`user_id\`);`)
  await db.run(sql`CREATE UNIQUE INDEX \`webauthn_credentials_credential_id_idx\` ON \`webauthn_credentials\` (\`credential_id\`);`)
  await db.run(sql`CREATE INDEX \`webauthn_credentials_updated_at_idx\` ON \`webauthn_credentials\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`webauthn_credentials_created_at_idx\` ON \`webauthn_credentials\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`stored_files\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`owner_id\` integer NOT NULL,
  	\`kind\` text NOT NULL,
  	\`storage_key\` text NOT NULL,
  	\`original_name_sanitized\` text NOT NULL,
  	\`mime_type\` text NOT NULL,
  	\`size_bytes\` numeric NOT NULL,
  	\`application_id\` integer,
  	\`listing_id\` integer,
  	\`revision_id\` integer,
  	\`sort_order\` numeric DEFAULT 0 NOT NULL,
  	\`superseded_at\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`owner_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`application_id\`) REFERENCES \`verification_applications\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`listing_id\`) REFERENCES \`listings\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`revision_id\`) REFERENCES \`listing_revisions\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`stored_files_owner_idx\` ON \`stored_files\` (\`owner_id\`);`)
  await db.run(sql`CREATE INDEX \`stored_files_kind_idx\` ON \`stored_files\` (\`kind\`);`)
  await db.run(sql`CREATE UNIQUE INDEX \`stored_files_storage_key_idx\` ON \`stored_files\` (\`storage_key\`);`)
  await db.run(sql`CREATE INDEX \`stored_files_application_idx\` ON \`stored_files\` (\`application_id\`);`)
  await db.run(sql`CREATE INDEX \`stored_files_listing_idx\` ON \`stored_files\` (\`listing_id\`);`)
  await db.run(sql`CREATE INDEX \`stored_files_revision_idx\` ON \`stored_files\` (\`revision_id\`);`)
  await db.run(sql`CREATE INDEX \`stored_files_superseded_at_idx\` ON \`stored_files\` (\`superseded_at\`);`)
  await db.run(sql`CREATE INDEX \`stored_files_updated_at_idx\` ON \`stored_files\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`stored_files_created_at_idx\` ON \`stored_files\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`owner_kind_idx\` ON \`stored_files\` (\`owner_id\`,\`kind\`);`)
  await db.run(sql`CREATE INDEX \`application_kind_idx\` ON \`stored_files\` (\`application_id\`,\`kind\`);`)
  await db.run(sql`CREATE INDEX \`listing_kind_idx\` ON \`stored_files\` (\`listing_id\`,\`kind\`);`)
  await db.run(sql`CREATE INDEX \`revision_kind_idx\` ON \`stored_files\` (\`revision_id\`,\`kind\`);`)
  await db.run(sql`CREATE TABLE \`verification_applications_decisions\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`decision\` text NOT NULL,
  	\`reason\` text NOT NULL,
  	\`decided_by_id\` integer NOT NULL,
  	\`decided_at\` text NOT NULL,
  	FOREIGN KEY (\`decided_by_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`verification_applications\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`verification_applications_decisions_order_idx\` ON \`verification_applications_decisions\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`verification_applications_decisions_parent_id_idx\` ON \`verification_applications_decisions\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`verification_applications_decisions_decided_by_idx\` ON \`verification_applications_decisions\` (\`decided_by_id\`);`)
  await db.run(sql`CREATE TABLE \`verification_applications\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`user_id\` integer NOT NULL,
  	\`status\` text DEFAULT 'SUBMITTED' NOT NULL,
  	\`cnic_number\` text NOT NULL,
  	\`date_of_birth\` text NOT NULL,
  	\`address\` text NOT NULL,
  	\`pre_check_result\` text,
  	\`info_request_message\` text,
  	\`submitted_at\` text NOT NULL,
  	\`attempt_number\` numeric DEFAULT 1 NOT NULL,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`user_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`verification_applications_user_idx\` ON \`verification_applications\` (\`user_id\`);`)
  await db.run(sql`CREATE INDEX \`verification_applications_status_idx\` ON \`verification_applications\` (\`status\`);`)
  await db.run(sql`CREATE INDEX \`verification_applications_cnic_number_idx\` ON \`verification_applications\` (\`cnic_number\`);`)
  await db.run(sql`CREATE INDEX \`verification_applications_submitted_at_idx\` ON \`verification_applications\` (\`submitted_at\`);`)
  await db.run(sql`CREATE INDEX \`verification_applications_updated_at_idx\` ON \`verification_applications\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`verification_applications_created_at_idx\` ON \`verification_applications\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`status_submittedAt_idx\` ON \`verification_applications\` (\`status\`,\`submitted_at\`);`)
  await db.run(sql`CREATE INDEX \`user_attemptNumber_idx\` ON \`verification_applications\` (\`user_id\`,\`attempt_number\`);`)
  await db.run(sql`CREATE TABLE \`categories\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`name\` text NOT NULL,
  	\`normalized_name\` text NOT NULL,
  	\`slug\` text NOT NULL,
  	\`is_active\` integer DEFAULT true NOT NULL,
  	\`created_by_id\` integer,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`created_by_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`categories_normalized_name_idx\` ON \`categories\` (\`normalized_name\`);`)
  await db.run(sql`CREATE UNIQUE INDEX \`categories_slug_idx\` ON \`categories\` (\`slug\`);`)
  await db.run(sql`CREATE INDEX \`categories_is_active_idx\` ON \`categories\` (\`is_active\`);`)
  await db.run(sql`CREATE INDEX \`categories_created_by_idx\` ON \`categories\` (\`created_by_id\`);`)
  await db.run(sql`CREATE INDEX \`categories_updated_at_idx\` ON \`categories\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`categories_created_at_idx\` ON \`categories\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`isActive_name_idx\` ON \`categories\` (\`is_active\`,\`name\`);`)
  await db.run(sql`CREATE TABLE \`listings_decisions\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`decision\` text NOT NULL,
  	\`reason\` text NOT NULL,
  	\`decided_by_id\` integer NOT NULL,
  	\`decided_at\` text NOT NULL,
  	FOREIGN KEY (\`decided_by_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`listings\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`listings_decisions_order_idx\` ON \`listings_decisions\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`listings_decisions_parent_id_idx\` ON \`listings_decisions\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`listings_decisions_decided_by_idx\` ON \`listings_decisions\` (\`decided_by_id\`);`)
  await db.run(sql`CREATE TABLE \`listings\` (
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
  await db.run(sql`CREATE TABLE \`listing_revisions_decisions\` (
  	\`_order\` integer NOT NULL,
  	\`_parent_id\` integer NOT NULL,
  	\`id\` text PRIMARY KEY NOT NULL,
  	\`decision\` text NOT NULL,
  	\`reason\` text NOT NULL,
  	\`decided_by_id\` integer NOT NULL,
  	\`decided_at\` text NOT NULL,
  	FOREIGN KEY (\`decided_by_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`_parent_id\`) REFERENCES \`listing_revisions\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`listing_revisions_decisions_order_idx\` ON \`listing_revisions_decisions\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`listing_revisions_decisions_parent_id_idx\` ON \`listing_revisions_decisions\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`listing_revisions_decisions_decided_by_idx\` ON \`listing_revisions_decisions\` (\`decided_by_id\`);`)
  await db.run(sql`CREATE TABLE \`listing_revisions\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`listing_id\` integer NOT NULL,
  	\`title\` text NOT NULL,
  	\`description\` text NOT NULL,
  	\`category_id\` integer NOT NULL,
  	\`serial_number\` text,
  	\`ownership_notes\` text,
  	\`status\` text DEFAULT 'PENDING' NOT NULL,
  	\`reason\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`listing_id\`) REFERENCES \`listings\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`category_id\`) REFERENCES \`categories\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`listing_revisions_listing_idx\` ON \`listing_revisions\` (\`listing_id\`);`)
  await db.run(sql`CREATE INDEX \`listing_revisions_category_idx\` ON \`listing_revisions\` (\`category_id\`);`)
  await db.run(sql`CREATE INDEX \`listing_revisions_status_idx\` ON \`listing_revisions\` (\`status\`);`)
  await db.run(sql`CREATE INDEX \`listing_revisions_updated_at_idx\` ON \`listing_revisions\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`listing_revisions_created_at_idx\` ON \`listing_revisions\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`listing_status_idx\` ON \`listing_revisions\` (\`listing_id\`,\`status\`);`)
  await db.run(sql`CREATE TABLE \`conversations\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`listing_id\` integer NOT NULL,
  	\`buyer_id\` integer NOT NULL,
  	\`seller_id\` integer NOT NULL,
  	\`last_message_at\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`listing_id\`) REFERENCES \`listings\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`buyer_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`seller_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`conversations_listing_idx\` ON \`conversations\` (\`listing_id\`);`)
  await db.run(sql`CREATE INDEX \`conversations_buyer_idx\` ON \`conversations\` (\`buyer_id\`);`)
  await db.run(sql`CREATE INDEX \`conversations_seller_idx\` ON \`conversations\` (\`seller_id\`);`)
  await db.run(sql`CREATE INDEX \`conversations_last_message_at_idx\` ON \`conversations\` (\`last_message_at\`);`)
  await db.run(sql`CREATE INDEX \`conversations_updated_at_idx\` ON \`conversations\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`conversations_created_at_idx\` ON \`conversations\` (\`created_at\`);`)
  await db.run(sql`CREATE UNIQUE INDEX \`listing_buyer_idx\` ON \`conversations\` (\`listing_id\`,\`buyer_id\`);`)
  await db.run(sql`CREATE INDEX \`buyer_lastMessageAt_idx\` ON \`conversations\` (\`buyer_id\`,\`last_message_at\`);`)
  await db.run(sql`CREATE INDEX \`seller_lastMessageAt_idx\` ON \`conversations\` (\`seller_id\`,\`last_message_at\`);`)
  await db.run(sql`CREATE TABLE \`messages\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`conversation_id\` integer NOT NULL,
  	\`sender_id\` integer NOT NULL,
  	\`body\` text NOT NULL,
  	\`read_at\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`conversation_id\`) REFERENCES \`conversations\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`sender_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`messages_conversation_idx\` ON \`messages\` (\`conversation_id\`);`)
  await db.run(sql`CREATE INDEX \`messages_sender_idx\` ON \`messages\` (\`sender_id\`);`)
  await db.run(sql`CREATE INDEX \`messages_read_at_idx\` ON \`messages\` (\`read_at\`);`)
  await db.run(sql`CREATE INDEX \`messages_updated_at_idx\` ON \`messages\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`messages_created_at_idx\` ON \`messages\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`conversation_createdAt_idx\` ON \`messages\` (\`conversation_id\`,\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`reports\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`reporter_id\` integer NOT NULL,
  	\`target_type\` text NOT NULL,
  	\`target_listing_id\` integer,
  	\`target_user_id\` integer,
  	\`target_conversation_id\` integer,
  	\`reason\` text NOT NULL,
  	\`details\` text NOT NULL,
  	\`status\` text DEFAULT 'OPEN' NOT NULL,
  	\`resolution_note\` text,
  	\`resolved_by_id\` integer,
  	\`resolved_at\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	FOREIGN KEY (\`reporter_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`target_listing_id\`) REFERENCES \`listings\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`target_user_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`target_conversation_id\`) REFERENCES \`conversations\`(\`id\`) ON UPDATE no action ON DELETE set null,
  	FOREIGN KEY (\`resolved_by_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`reports_reporter_idx\` ON \`reports\` (\`reporter_id\`);`)
  await db.run(sql`CREATE INDEX \`reports_target_type_idx\` ON \`reports\` (\`target_type\`);`)
  await db.run(sql`CREATE INDEX \`reports_target_listing_idx\` ON \`reports\` (\`target_listing_id\`);`)
  await db.run(sql`CREATE INDEX \`reports_target_user_idx\` ON \`reports\` (\`target_user_id\`);`)
  await db.run(sql`CREATE INDEX \`reports_target_conversation_idx\` ON \`reports\` (\`target_conversation_id\`);`)
  await db.run(sql`CREATE INDEX \`reports_status_idx\` ON \`reports\` (\`status\`);`)
  await db.run(sql`CREATE INDEX \`reports_resolved_by_idx\` ON \`reports\` (\`resolved_by_id\`);`)
  await db.run(sql`CREATE INDEX \`reports_updated_at_idx\` ON \`reports\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`reports_created_at_idx\` ON \`reports\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`status_createdAt_idx\` ON \`reports\` (\`status\`,\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`targetType_status_idx\` ON \`reports\` (\`target_type\`,\`status\`);`)
  await db.run(sql`CREATE TABLE \`payload_kv\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`key\` text NOT NULL,
  	\`data\` text NOT NULL
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`payload_kv_key_idx\` ON \`payload_kv\` (\`key\`);`)
  await db.run(sql`CREATE TABLE \`payload_locked_documents\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`global_slug\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  );
  `)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_global_slug_idx\` ON \`payload_locked_documents\` (\`global_slug\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_updated_at_idx\` ON \`payload_locked_documents\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_created_at_idx\` ON \`payload_locked_documents\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`payload_locked_documents_rels\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`order\` integer,
  	\`parent_id\` integer NOT NULL,
  	\`path\` text NOT NULL,
  	\`users_id\` integer,
  	\`sessions_id\` integer,
  	\`one_time_tokens_id\` integer,
  	\`webauthn_credentials_id\` integer,
  	\`stored_files_id\` integer,
  	\`verification_applications_id\` integer,
  	\`categories_id\` integer,
  	\`listings_id\` integer,
  	\`listing_revisions_id\` integer,
  	\`conversations_id\` integer,
  	\`messages_id\` integer,
  	\`reports_id\` integer,
  	FOREIGN KEY (\`parent_id\`) REFERENCES \`payload_locked_documents\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`users_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`sessions_id\`) REFERENCES \`sessions\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`one_time_tokens_id\`) REFERENCES \`one_time_tokens\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`webauthn_credentials_id\`) REFERENCES \`webauthn_credentials\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`stored_files_id\`) REFERENCES \`stored_files\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`verification_applications_id\`) REFERENCES \`verification_applications\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`categories_id\`) REFERENCES \`categories\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`listings_id\`) REFERENCES \`listings\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`listing_revisions_id\`) REFERENCES \`listing_revisions\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`conversations_id\`) REFERENCES \`conversations\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`messages_id\`) REFERENCES \`messages\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`reports_id\`) REFERENCES \`reports\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_order_idx\` ON \`payload_locked_documents_rels\` (\`order\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_parent_idx\` ON \`payload_locked_documents_rels\` (\`parent_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_path_idx\` ON \`payload_locked_documents_rels\` (\`path\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_users_id_idx\` ON \`payload_locked_documents_rels\` (\`users_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_sessions_id_idx\` ON \`payload_locked_documents_rels\` (\`sessions_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_one_time_tokens_id_idx\` ON \`payload_locked_documents_rels\` (\`one_time_tokens_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_webauthn_credentials_id_idx\` ON \`payload_locked_documents_rels\` (\`webauthn_credentials_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_stored_files_id_idx\` ON \`payload_locked_documents_rels\` (\`stored_files_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_verification_applications__idx\` ON \`payload_locked_documents_rels\` (\`verification_applications_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_categories_id_idx\` ON \`payload_locked_documents_rels\` (\`categories_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_listings_id_idx\` ON \`payload_locked_documents_rels\` (\`listings_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_listing_revisions_id_idx\` ON \`payload_locked_documents_rels\` (\`listing_revisions_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_conversations_id_idx\` ON \`payload_locked_documents_rels\` (\`conversations_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_messages_id_idx\` ON \`payload_locked_documents_rels\` (\`messages_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_reports_id_idx\` ON \`payload_locked_documents_rels\` (\`reports_id\`);`)
  await db.run(sql`CREATE TABLE \`payload_preferences\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`key\` text,
  	\`value\` text,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  );
  `)
  await db.run(sql`CREATE INDEX \`payload_preferences_key_idx\` ON \`payload_preferences\` (\`key\`);`)
  await db.run(sql`CREATE INDEX \`payload_preferences_updated_at_idx\` ON \`payload_preferences\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`payload_preferences_created_at_idx\` ON \`payload_preferences\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`payload_preferences_rels\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`order\` integer,
  	\`parent_id\` integer NOT NULL,
  	\`path\` text NOT NULL,
  	\`users_id\` integer,
  	FOREIGN KEY (\`parent_id\`) REFERENCES \`payload_preferences\`(\`id\`) ON UPDATE no action ON DELETE cascade,
  	FOREIGN KEY (\`users_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`payload_preferences_rels_order_idx\` ON \`payload_preferences_rels\` (\`order\`);`)
  await db.run(sql`CREATE INDEX \`payload_preferences_rels_parent_idx\` ON \`payload_preferences_rels\` (\`parent_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_preferences_rels_path_idx\` ON \`payload_preferences_rels\` (\`path\`);`)
  await db.run(sql`CREATE INDEX \`payload_preferences_rels_users_id_idx\` ON \`payload_preferences_rels\` (\`users_id\`);`)
  await db.run(sql`CREATE TABLE \`payload_migrations\` (
  	\`id\` integer PRIMARY KEY NOT NULL,
  	\`name\` text,
  	\`batch\` numeric,
  	\`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
  	\`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  );
  `)
  await db.run(sql`CREATE INDEX \`payload_migrations_updated_at_idx\` ON \`payload_migrations\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`payload_migrations_created_at_idx\` ON \`payload_migrations\` (\`created_at\`);`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP TABLE \`users\`;`)
  await db.run(sql`DROP TABLE \`sessions\`;`)
  await db.run(sql`DROP TABLE \`one_time_tokens\`;`)
  await db.run(sql`DROP TABLE \`webauthn_credentials\`;`)
  await db.run(sql`DROP TABLE \`stored_files\`;`)
  await db.run(sql`DROP TABLE \`verification_applications_decisions\`;`)
  await db.run(sql`DROP TABLE \`verification_applications\`;`)
  await db.run(sql`DROP TABLE \`categories\`;`)
  await db.run(sql`DROP TABLE \`listings_decisions\`;`)
  await db.run(sql`DROP TABLE \`listings\`;`)
  await db.run(sql`DROP TABLE \`listing_revisions_decisions\`;`)
  await db.run(sql`DROP TABLE \`listing_revisions\`;`)
  await db.run(sql`DROP TABLE \`conversations\`;`)
  await db.run(sql`DROP TABLE \`messages\`;`)
  await db.run(sql`DROP TABLE \`reports\`;`)
  await db.run(sql`DROP TABLE \`payload_kv\`;`)
  await db.run(sql`DROP TABLE \`payload_locked_documents\`;`)
  await db.run(sql`DROP TABLE \`payload_locked_documents_rels\`;`)
  await db.run(sql`DROP TABLE \`payload_preferences\`;`)
  await db.run(sql`DROP TABLE \`payload_preferences_rels\`;`)
  await db.run(sql`DROP TABLE \`payload_migrations\`;`)
}
