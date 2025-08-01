import { Migration } from '@mikro-orm/migrations';

export class Migration20250728040500_enhance_models_corrected extends Migration {

  override async up(): Promise<void> {
    // Create base tables first (from original migration)
    this.addSql(`create table "organization" ("id" varchar(255) not null, "name" varchar(255) not null, "created_at" date not null, "updated_at" date not null, constraint "organization_pkey" primary key ("id"));`);

    this.addSql(`create table "chart_of_account" ("id" varchar(255) not null, "organization_id" varchar(255) not null, "account_name" varchar(255) not null, "account_type" varchar(255) not null, "account_code" varchar(255) null, "is_active" boolean not null default true, "created_at" date not null, "updated_at" date not null, constraint "chart_of_account_pkey" primary key ("id"));`);

    this.addSql(`create table "bank_transaction" ("id" varchar(255) not null, "organization_id" varchar(255) not null, "bank_account_id" varchar(255) not null, "date" date not null, "amount" numeric(10,0) not null, "description" varchar(255) null, "raw_data" jsonb null, "matched_entry_id" varchar(255) null, "created_at" date not null, "updated_at" date not null, constraint "bank_transaction_pkey" primary key ("id"));`);

    this.addSql(`create table "user" ("id" varchar(255) not null, "organization_id" varchar(255) not null, "email" varchar(255) not null, "password_hash" varchar(255) not null, "role" varchar(255) not null, "created_at" date not null, "updated_at" date not null, constraint "user_pkey" primary key ("id"));`);

    this.addSql(`create table "general_ledger_entry" ("id" varchar(255) not null, "organization_id" varchar(255) not null, "date" date not null, "description" varchar(255) not null, "created_by" varchar(255) not null, "user_id" varchar(255) not null, "linked_transaction_id" varchar(255) null, "created_at" date not null, "updated_at" date not null, constraint "general_ledger_entry_pkey" primary key ("id"));`);

    this.addSql(`create table "general_ledger_line" ("id" varchar(255) not null, "entry_id" varchar(255) not null, "account_id" varchar(255) not null, "debit" numeric(10,0) null, "credit" numeric(10,0) null, constraint "general_ledger_line_pkey" primary key ("id"));`);

    // Create new tables with matching varchar(255) IDs
    this.addSql(`create table "bank_connection" ("id" varchar(255) not null, "organization_id" varchar(255) not null, "plaid_access_token" varchar(255) not null, "plaid_item_id" varchar(255) not null, "bank_name" varchar(255) not null, "account_name" varchar(255) not null, "account_type" varchar(255) not null, "last_sync" timestamptz not null, "is_active" boolean not null default true, "created_at" timestamptz not null, "updated_at" timestamptz not null, constraint "PK_bank_connection" primary key ("id"));`);

    this.addSql(`create table "aitransaction_suggestion" ("id" varchar(255) not null, "bank_transaction_id" varchar(255) not null, "suggested_description" varchar(255) not null, "suggested_entries" jsonb not null, "confidence_score" decimal(3,2) not null, "status" varchar(255) not null default 'PENDING', "created_at" timestamptz not null, "updated_at" timestamptz not null, constraint "PK_aitransaction_suggestion" primary key ("id"));`);

    // Add foreign key constraints for base tables
    this.addSql(`alter table "chart_of_account" add constraint "chart_of_account_organization_id_foreign" foreign key ("organization_id") references "organization" ("id") on update cascade;`);
    this.addSql(`alter table "bank_transaction" add constraint "bank_transaction_organization_id_foreign" foreign key ("organization_id") references "organization" ("id") on update cascade;`);
    this.addSql(`alter table "user" add constraint "user_organization_id_foreign" foreign key ("organization_id") references "organization" ("id") on update cascade;`);
    this.addSql(`alter table "general_ledger_entry" add constraint "general_ledger_entry_organization_id_foreign" foreign key ("organization_id") references "organization" ("id") on update cascade;`);
    this.addSql(`alter table "general_ledger_entry" add constraint "general_ledger_entry_user_id_foreign" foreign key ("user_id") references "user" ("id") on update cascade;`);
    this.addSql(`alter table "general_ledger_entry" add constraint "general_ledger_entry_linked_transaction_id_foreign" foreign key ("linked_transaction_id") references "bank_transaction" ("id") on update cascade on delete set null;`);
    this.addSql(`alter table "general_ledger_line" add constraint "general_ledger_line_entry_id_foreign" foreign key ("entry_id") references "general_ledger_entry" ("id") on update cascade;`);
    this.addSql(`alter table "general_ledger_line" add constraint "general_ledger_line_account_id_foreign" foreign key ("account_id") references "chart_of_account" ("id") on update cascade;`);

    // Add foreign key constraints for new tables
    this.addSql(`alter table "bank_connection" add constraint "FK_bank_connection_organization" foreign key ("organization_id") references "organization" ("id") on update cascade;`);
    this.addSql(`alter table "aitransaction_suggestion" add constraint "FK_aitransaction_suggestion_bank_transaction" foreign key ("bank_transaction_id") references "bank_transaction" ("id") on update cascade;`);

    // Enhance existing tables - ChartOfAccount
    this.addSql(`alter table "chart_of_account" add column "account_number" varchar(20) null;`);
    this.addSql(`alter table "chart_of_account" add column "parent_account_id" varchar(255) null;`);
    this.addSql(`alter table "chart_of_account" add column "normal_balance" varchar(10) not null default 'DEBIT';`);
    this.addSql(`alter table "chart_of_account" add column "account_level" int not null default 1;`);
    this.addSql(`alter table "chart_of_account" add constraint "FK_chart_of_account_parent" foreign key ("parent_account_id") references "chart_of_account" ("id") on update cascade on delete set null;`);

    // Enhance existing tables - BankTransaction
    this.addSql(`alter table "bank_transaction" add column "plaid_transaction_id" varchar(255) null;`);
    this.addSql(`alter table "bank_transaction" add column "category_confidence" decimal(3,2) null;`);
    this.addSql(`alter table "bank_transaction" add column "status" varchar(20) not null default 'PENDING';`);
    this.addSql(`alter table "bank_transaction" add constraint "UQ_bank_transaction_plaid_id" unique ("plaid_transaction_id");`);

    // Enhance existing tables - GeneralLedgerEntry
    this.addSql(`alter table "general_ledger_entry" add column "entry_type" varchar(20) not null default 'MANUAL';`);
    this.addSql(`alter table "general_ledger_entry" add column "status" varchar(20) not null default 'DRAFT';`);
    this.addSql(`alter table "general_ledger_entry" add column "reference_number" varchar(50) null;`);
    this.addSql(`alter table "general_ledger_entry" add column "reversal_entry_id" varchar(255) null;`);
    this.addSql(`alter table "general_ledger_entry" add constraint "FK_general_ledger_entry_reversal" foreign key ("reversal_entry_id") references "general_ledger_entry" ("id") on update cascade on delete set null;`);

    // Add check constraints
    this.addSql(`alter table "chart_of_account" add constraint "CHK_chart_of_account_type" check(account_type IN ('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE'));`);
    this.addSql(`alter table "chart_of_account" add constraint "CHK_chart_of_account_normal_balance" check(normal_balance IN ('DEBIT', 'CREDIT'));`);
    this.addSql(`alter table "bank_transaction" add constraint "CHK_bank_transaction_status" check(status IN ('PENDING', 'CATEGORIZED', 'POSTED', 'IGNORED'));`);
    this.addSql(`alter table "general_ledger_entry" add constraint "CHK_general_ledger_entry_type" check(entry_type IN ('MANUAL', 'BANK_IMPORT', 'ADJUSTMENT'));`);
    this.addSql(`alter table "general_ledger_entry" add constraint "CHK_general_ledger_entry_status" check(status IN ('DRAFT', 'POSTED', 'REVERSED'));`);
    this.addSql(`alter table "aitransaction_suggestion" add constraint "CHK_aitransaction_suggestion_confidence" check(confidence_score >= 0 AND confidence_score <= 1);`);
    this.addSql(`alter table "aitransaction_suggestion" add constraint "CHK_aitransaction_suggestion_status" check(status IN ('PENDING', 'APPROVED', 'REJECTED'));`);

    // Add performance indexes
    this.addSql(`create index "IDX_chart_of_account_organization_type" on "chart_of_account" ("organization_id", "account_type");`);
    this.addSql(`create index "IDX_chart_of_account_parent" on "chart_of_account" ("parent_account_id");`);
    this.addSql(`create index "IDX_bank_transaction_organization_status" on "bank_transaction" ("organization_id", "status");`);
    this.addSql(`create index "IDX_bank_transaction_date" on "bank_transaction" ("date");`);
    this.addSql(`create index "IDX_general_ledger_entry_organization_status" on "general_ledger_entry" ("organization_id", "status");`);
    this.addSql(`create index "IDX_general_ledger_entry_date" on "general_ledger_entry" ("date");`);
    this.addSql(`create index "IDX_aitransaction_suggestion_status" on "aitransaction_suggestion" ("status");`);
    this.addSql(`create index "IDX_bank_connection_organization_active" on "bank_connection" ("organization_id", "is_active");`);
  }

  override async down(): Promise<void> {
    // Drop indexes
    this.addSql(`drop index if exists "IDX_chart_of_account_organization_type";`);
    this.addSql(`drop index if exists "IDX_chart_of_account_parent";`);
    this.addSql(`drop index if exists "IDX_bank_transaction_organization_status";`);
    this.addSql(`drop index if exists "IDX_bank_transaction_date";`);
    this.addSql(`drop index if exists "IDX_general_ledger_entry_organization_status";`);
    this.addSql(`drop index if exists "IDX_general_ledger_entry_date";`);
    this.addSql(`drop index if exists "IDX_aitransaction_suggestion_status";`);
    this.addSql(`drop index if exists "IDX_bank_connection_organization_active";`);

    // Drop new tables
    this.addSql(`drop table if exists "aitransaction_suggestion" cascade;`);
    this.addSql(`drop table if exists "bank_connection" cascade;`);

    // Drop all tables
    this.addSql(`drop table if exists "general_ledger_line" cascade;`);
    this.addSql(`drop table if exists "general_ledger_entry" cascade;`);
    this.addSql(`drop table if exists "user" cascade;`);
    this.addSql(`drop table if exists "bank_transaction" cascade;`);
    this.addSql(`drop table if exists "chart_of_account" cascade;`);
    this.addSql(`drop table if exists "organization" cascade;`);
  }

}