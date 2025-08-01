import { Migration } from '@mikro-orm/migrations';

export class Migration20250729041645_create_invoicing_system extends Migration {

  override async up(): Promise<void> {
    // Create invoice_template table
    this.addSql(`create table "invoice_template" ("id" varchar(255) not null, "organization_id" varchar(255) not null, "name" varchar(255) not null, "is_default" boolean not null default false, "template_data" jsonb not null, "created_at" timestamptz not null, "updated_at" timestamptz not null, constraint "invoice_template_pkey" primary key ("id"));`);
    this.addSql(`create index "invoice_template_organization_id_index" on "invoice_template" ("organization_id");`);
    this.addSql(`alter table "invoice_template" add constraint "invoice_template_organization_id_name_unique" unique ("organization_id", "name");`);

    // Create customer table
    this.addSql(`create table "customer" ("id" varchar(255) not null, "organization_id" varchar(255) not null, "customer_number" varchar(255) not null, "company_name" varchar(255) null, "contact_name" varchar(255) not null, "email" varchar(255) not null, "phone" varchar(255) null, "billing_address" jsonb not null, "shipping_address" jsonb null, "payment_terms" varchar(255) not null default 'Net 30', "credit_limit" numeric(15,2) null, "tax_exempt" boolean not null default false, "tax_id" varchar(255) null, "currency" varchar(255) not null default 'USD', "portal_access" boolean not null default true, "portal_password_hash" varchar(255) null, "portal_last_login" timestamptz null, "created_at" timestamptz not null, "updated_at" timestamptz not null, constraint "customer_pkey" primary key ("id"));`);
    this.addSql(`create index "customer_organization_id_index" on "customer" ("organization_id");`);
    this.addSql(`create index "customer_customer_number_index" on "customer" ("customer_number");`);
    this.addSql(`create index "customer_email_index" on "customer" ("email");`);
    this.addSql(`alter table "customer" add constraint "customer_organization_id_email_unique" unique ("organization_id", "email");`);
    this.addSql(`alter table "customer" add constraint "customer_organization_id_customer_number_unique" unique ("organization_id", "customer_number");`);

    // Create invoice table
    this.addSql(`create table "invoice" ("id" varchar(255) not null, "invoice_number" varchar(255) not null, "customer_id" varchar(255) not null, "organization_id" varchar(255) not null, "template_id" varchar(255) null, "status" text check ("status" in ('DRAFT', 'SENT', 'VIEWED', 'PAID', 'PARTIALLY_PAID', 'OVERDUE', 'CANCELLED')) not null default 'DRAFT', "issue_date" date not null, "due_date" date not null, "subtotal" numeric(15,2) not null, "tax_amount" numeric(15,2) not null default 0, "total" numeric(15,2) not null, "currency" varchar(255) not null default 'USD', "exchange_rate" numeric(10,6) null, "payment_terms" varchar(255) not null default 'Net 30', "notes" text null, "internal_notes" text null, "pdf_url" varchar(255) null, "sent_at" timestamptz null, "viewed_at" timestamptz null, "paid_at" timestamptz null, "created_at" timestamptz not null, "updated_at" timestamptz not null, constraint "invoice_pkey" primary key ("id"));`);
    this.addSql(`create index "invoice_invoice_number_index" on "invoice" ("invoice_number");`);
    this.addSql(`create index "invoice_customer_id_index" on "invoice" ("customer_id");`);
    this.addSql(`create index "invoice_organization_id_index" on "invoice" ("organization_id");`);
    this.addSql(`create index "invoice_status_index" on "invoice" ("status");`);
    this.addSql(`create index "invoice_issue_date_index" on "invoice" ("issue_date");`);
    this.addSql(`create index "invoice_due_date_index" on "invoice" ("due_date");`);
    this.addSql(`alter table "invoice" add constraint "invoice_organization_id_invoice_number_unique" unique ("organization_id", "invoice_number");`);

    // Create invoice_line_item table
    this.addSql(`create table "invoice_line_item" ("id" varchar(255) not null, "invoice_id" varchar(255) not null, "description" text not null, "quantity" numeric(10,3) not null default 1, "unit_price" numeric(15,2) not null, "tax_rate" numeric(5,4) not null default 0, "total" numeric(15,2) not null, "account_id" varchar(255) null, "created_at" timestamptz not null, constraint "invoice_line_item_pkey" primary key ("id"));`);
    this.addSql(`create index "invoice_line_item_invoice_id_index" on "invoice_line_item" ("invoice_id");`);
    this.addSql(`create index "invoice_line_item_account_id_index" on "invoice_line_item" ("account_id");`);

    // Create payment table
    this.addSql(`create table "payment" ("id" varchar(255) not null, "invoice_id" varchar(255) not null, "customer_id" varchar(255) not null, "organization_id" varchar(255) not null, "amount" numeric(15,2) not null, "currency" varchar(255) not null default 'USD', "payment_method" jsonb not null, "payment_processor" varchar(255) not null, "processor_transaction_id" varchar(255) not null, "processor_fee" numeric(15,2) not null default 0, "net_amount" numeric(15,2) not null, "status" text check ("status" in ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED')) not null default 'PENDING', "processed_at" timestamptz null, "journal_entry_id" varchar(255) null, "failure_reason" text null, "metadata" jsonb null, "created_at" timestamptz not null, "updated_at" timestamptz not null, constraint "payment_pkey" primary key ("id"));`);
    this.addSql(`create index "payment_invoice_id_index" on "payment" ("invoice_id");`);
    this.addSql(`create index "payment_customer_id_index" on "payment" ("customer_id");`);
    this.addSql(`create index "payment_organization_id_index" on "payment" ("organization_id");`);
    this.addSql(`create index "payment_processor_transaction_id_index" on "payment" ("processor_transaction_id");`);
    this.addSql(`create index "payment_status_index" on "payment" ("status");`);

    // Add foreign key constraints
    this.addSql(`alter table "invoice_template" add constraint "invoice_template_organization_id_foreign" foreign key ("organization_id") references "organization" ("id") on update cascade;`);
    this.addSql(`alter table "customer" add constraint "customer_organization_id_foreign" foreign key ("organization_id") references "organization" ("id") on update cascade;`);
    this.addSql(`alter table "invoice" add constraint "invoice_customer_id_foreign" foreign key ("customer_id") references "customer" ("id") on update cascade;`);
    this.addSql(`alter table "invoice" add constraint "invoice_organization_id_foreign" foreign key ("organization_id") references "organization" ("id") on update cascade;`);
    this.addSql(`alter table "invoice" add constraint "invoice_template_id_foreign" foreign key ("template_id") references "invoice_template" ("id") on update cascade on delete set null;`);
    this.addSql(`alter table "invoice_line_item" add constraint "invoice_line_item_invoice_id_foreign" foreign key ("invoice_id") references "invoice" ("id") on update cascade;`);
    this.addSql(`alter table "invoice_line_item" add constraint "invoice_line_item_account_id_foreign" foreign key ("account_id") references "chart_of_account" ("id") on update cascade on delete set null;`);
    this.addSql(`alter table "payment" add constraint "payment_invoice_id_foreign" foreign key ("invoice_id") references "invoice" ("id") on update cascade;`);
    this.addSql(`alter table "payment" add constraint "payment_customer_id_foreign" foreign key ("customer_id") references "customer" ("id") on update cascade;`);
    this.addSql(`alter table "payment" add constraint "payment_organization_id_foreign" foreign key ("organization_id") references "organization" ("id") on update cascade;`);
    this.addSql(`alter table "payment" add constraint "payment_journal_entry_id_foreign" foreign key ("journal_entry_id") references "general_ledger_entry" ("id") on update cascade on delete set null;`);

    // Add check constraints for data integrity
    this.addSql(`alter table "customer" add constraint "customer_credit_limit_positive" check (credit_limit IS NULL OR credit_limit >= 0);`);
    this.addSql(`alter table "invoice" add constraint "invoice_total_positive" check (total >= 0);`);
    this.addSql(`alter table "invoice" add constraint "invoice_due_after_issue" check (due_date >= issue_date);`);
    this.addSql(`alter table "invoice_line_item" add constraint "line_items_quantity_positive" check (quantity > 0);`);
    this.addSql(`alter table "invoice_line_item" add constraint "line_items_unit_price_positive" check (unit_price >= 0);`);
    this.addSql(`alter table "invoice_line_item" add constraint "line_items_total_positive" check (total >= 0);`);
    this.addSql(`alter table "payment" add constraint "payment_amount_positive" check (amount > 0);`);
    this.addSql(`alter table "payment" add constraint "payment_net_amount_positive" check (net_amount >= 0);`);

    // Add performance indexes
    this.addSql(`create index "idx_customer_organization_status" on "customer" ("organization_id", "portal_access");`);
    this.addSql(`create index "idx_invoice_organization_status" on "invoice" ("organization_id", "status");`);
    this.addSql(`create index "idx_invoice_customer_status" on "invoice" ("customer_id", "status");`);
    this.addSql(`create index "idx_payment_organization_status" on "payment" ("organization_id", "status");`);
    this.addSql(`create index "idx_payment_processed_at" on "payment" ("processed_at");`);
    this.addSql(`create index "idx_invoice_template_organization_default" on "invoice_template" ("organization_id", "is_default");`);
  }

  override async down(): Promise<void> {
    // Drop foreign key constraints first
    this.addSql(`alter table "invoice" drop constraint "invoice_template_id_foreign";`);
    this.addSql(`alter table "invoice" drop constraint "invoice_customer_id_foreign";`);
    this.addSql(`alter table "payment" drop constraint "payment_customer_id_foreign";`);
    this.addSql(`alter table "invoice_line_item" drop constraint "invoice_line_item_invoice_id_foreign";`);
    this.addSql(`alter table "payment" drop constraint "payment_invoice_id_foreign";`);

    // Drop tables in reverse order
    this.addSql(`drop table if exists "payment" cascade;`);
    this.addSql(`drop table if exists "invoice_line_item" cascade;`);
    this.addSql(`drop table if exists "invoice" cascade;`);
    this.addSql(`drop table if exists "customer" cascade;`);
    this.addSql(`drop table if exists "invoice_template" cascade;`);

    // Drop performance indexes
    this.addSql(`drop index if exists "idx_customer_organization_status";`);
    this.addSql(`drop index if exists "idx_invoice_organization_status";`);
    this.addSql(`drop index if exists "idx_invoice_customer_status";`);
    this.addSql(`drop index if exists "idx_payment_organization_status";`);
    this.addSql(`drop index if exists "idx_payment_processed_at";`);
    this.addSql(`drop index if exists "idx_invoice_template_organization_default";`);
  }

}