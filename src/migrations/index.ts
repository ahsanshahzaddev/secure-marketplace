import * as migration_20261111_220653_initial_schema from './20261111_220653_initial_schema';
import * as migration_20261111_223621_add_application_city from './20261111_223621_add_application_city';
import * as migration_20261111_225749_listings_drafts_and_revision_files from './20261111_225749_listings_drafts_and_revision_files';
import * as migration_20261111_234751_add_user_show_city from './20261111_234751_add_user_show_city';
import * as migration_20261112_001424_add_report_indexes_and_dedupe_key from './20261112_001424_add_report_indexes_and_dedupe_key';
import * as migration_20261222_234651_add_listing_ai_verification from './20261222_234651_add_listing_ai_verification';

export const migrations = [
  {
    up: migration_20261111_220653_initial_schema.up,
    down: migration_20261111_220653_initial_schema.down,
    name: '20261111_220653_initial_schema',
  },
  {
    up: migration_20261111_223621_add_application_city.up,
    down: migration_20261111_223621_add_application_city.down,
    name: '20261111_223621_add_application_city',
  },
  {
    up: migration_20261111_225749_listings_drafts_and_revision_files.up,
    down: migration_20261111_225749_listings_drafts_and_revision_files.down,
    name: '20261111_225749_listings_drafts_and_revision_files',
  },
  {
    up: migration_20261111_234751_add_user_show_city.up,
    down: migration_20261111_234751_add_user_show_city.down,
    name: '20261111_234751_add_user_show_city',
  },
  {
    up: migration_20261112_001424_add_report_indexes_and_dedupe_key.up,
    down: migration_20261112_001424_add_report_indexes_and_dedupe_key.down,
    name: '20261112_001424_add_report_indexes_and_dedupe_key',
  },
  {
    up: migration_20261222_234651_add_listing_ai_verification.up,
    down: migration_20261222_234651_add_listing_ai_verification.down,
    name: '20261222_234651_add_listing_ai_verification'
  },
];
