#!/bin/bash
# Automated setup script for Aria Finance PostgreSQL schema

set -e

DB_NAME="aria_finance"

# Create database if it doesn't exist
echo "Creating database $DB_NAME if not exists..."
psql -U "$USER" -tc "SELECT 1 FROM pg_database WHERE datname = '$DB_NAME'" | grep -q 1 || createdb "$DB_NAME"

echo "Running schema setup..."
psql -U "$USER" -d "$DB_NAME" <<'EOSQL'
-- organizations
CREATE TABLE IF NOT EXISTS organizations (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- users
CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- chart_of_accounts
CREATE TABLE IF NOT EXISTS chart_of_accounts (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    account_name TEXT NOT NULL,
    account_type TEXT NOT NULL CHECK (account_type IN ('Asset', 'Liability', 'Equity', 'Revenue', 'Expense')),
    account_code TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_id, account_code)
);

-- general_ledger_entries
CREATE TABLE IF NOT EXISTS general_ledger_entries (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    date DATE NOT NULL,
    description TEXT NOT NULL,
    created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    linked_transaction_id UUID REFERENCES bank_transactions(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- general_ledger_lines
CREATE TABLE IF NOT EXISTS general_ledger_lines (
    id UUID PRIMARY KEY,
    entry_id UUID NOT NULL REFERENCES general_ledger_entries(id) ON DELETE CASCADE,
    account_id UUID NOT NULL REFERENCES chart_of_accounts(id) ON DELETE RESTRICT,
    debit NUMERIC(16,2),
    credit NUMERIC(16,2),
    CHECK (debit IS NULL OR credit IS NULL),
    CHECK (debit IS NOT NULL OR credit IS NOT NULL)
);

-- bank_transactions
CREATE TABLE IF NOT EXISTS bank_transactions (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    bank_account_id TEXT NOT NULL,
    date DATE NOT NULL,
    amount NUMERIC(16,2) NOT NULL,
    description TEXT,
    raw_data JSONB,
    matched_entry_id UUID REFERENCES general_ledger_entries(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
EOSQL

echo "Schema setup complete."
