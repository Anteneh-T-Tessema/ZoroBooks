-- organizations

-- 1. Create tables without circular foreign key constraints
CREATE TABLE IF NOT EXISTS organizations (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS chart_of_accounts (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL,
    account_name TEXT NOT NULL,
    account_type TEXT NOT NULL CHECK (account_type IN ('Asset', 'Liability', 'Equity', 'Revenue', 'Expense')),
    account_code TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (organization_id, account_code)
);

CREATE TABLE IF NOT EXISTS bank_transactions (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL,
    bank_account_id TEXT NOT NULL,
    date DATE NOT NULL,
    amount NUMERIC(16,2) NOT NULL,
    description TEXT,
    raw_data JSONB,
    matched_entry_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS general_ledger_entries (
    id UUID PRIMARY KEY,
    organization_id UUID NOT NULL,
    date DATE NOT NULL,
    description TEXT NOT NULL,
    created_by UUID NOT NULL,
    linked_transaction_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS general_ledger_lines (
    id UUID PRIMARY KEY,
    entry_id UUID NOT NULL,
    account_id UUID NOT NULL,
    debit NUMERIC(16,2),
    credit NUMERIC(16,2),
    CHECK (debit IS NULL OR credit IS NULL),
    CHECK (debit IS NOT NULL OR credit IS NOT NULL)
);

-- 2. Add foreign key constraints after all tables are created
ALTER TABLE users ADD CONSTRAINT fk_users_org FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE chart_of_accounts ADD CONSTRAINT fk_coa_org FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE bank_transactions ADD CONSTRAINT fk_banktx_org FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE bank_transactions ADD CONSTRAINT fk_banktx_matched_entry FOREIGN KEY (matched_entry_id) REFERENCES general_ledger_entries(id);
ALTER TABLE general_ledger_entries ADD CONSTRAINT fk_gle_org FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE;
ALTER TABLE general_ledger_entries ADD CONSTRAINT fk_gle_created_by FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT;
ALTER TABLE general_ledger_entries ADD CONSTRAINT fk_gle_linked_tx FOREIGN KEY (linked_transaction_id) REFERENCES bank_transactions(id);
ALTER TABLE general_ledger_lines ADD CONSTRAINT fk_gll_entry FOREIGN KEY (entry_id) REFERENCES general_ledger_entries(id) ON DELETE CASCADE;
ALTER TABLE general_ledger_lines ADD CONSTRAINT fk_gll_account FOREIGN KEY (account_id) REFERENCES chart_of_accounts(id) ON DELETE RESTRICT;
-- 3. Sample data inserts
-- Organizations
INSERT INTO organizations (id, name) VALUES ('00000000-0000-0000-0000-000000000001', 'Demo Organization');

-- Users
INSERT INTO users (id, organization_id, email, password_hash, role) VALUES (
    '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000000001', 'admin@demo.com', 'hashedpassword', 'admin'
);

-- Chart of Accounts
INSERT INTO chart_of_accounts (id, organization_id, account_name, account_type, account_code) VALUES
    ('00000000-0000-0000-0000-000000000101', '00000000-0000-0000-0000-000000000001', 'Cash', 'Asset', '1000'),
    ('00000000-0000-0000-0000-000000000102', '00000000-0000-0000-0000-000000000001', 'Bank', 'Asset', '1010'),
    ('00000000-0000-0000-0000-000000000201', '00000000-0000-0000-0000-000000000001', 'Accounts Payable', 'Liability', '2000'),
    ('00000000-0000-0000-0000-000000000301', '00000000-0000-0000-0000-000000000001', 'Owner Equity', 'Equity', '3000'),
    ('00000000-0000-0000-0000-000000000401', '00000000-0000-0000-0000-000000000001', 'Sales Revenue', 'Revenue', '4000'),
    ('00000000-0000-0000-0000-000000000501', '00000000-0000-0000-0000-000000000001', 'Office Expense', 'Expense', '5000');

-- Bank Transactions
INSERT INTO bank_transactions (id, organization_id, bank_account_id, date, amount, description) VALUES (
    '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-000000000001', 'Bank-001', '2025-07-01', 1000.00, 'Initial deposit'
);

-- General Ledger Entries
INSERT INTO general_ledger_entries (id, organization_id, date, description, created_by) VALUES (
    '00000000-0000-0000-0000-000000002001', '00000000-0000-0000-0000-000000000001', '2025-07-01', 'Initial deposit', '00000000-0000-0000-0000-000000000011'
);

-- General Ledger Lines
INSERT INTO general_ledger_lines (id, entry_id, account_id, debit, credit) VALUES
    ('00000000-0000-0000-0000-000000003001', '00000000-0000-0000-0000-000000002001', '00000000-0000-0000-0000-000000000102', 1000.00, NULL), -- Bank (debit)
    ('00000000-0000-0000-0000-000000003002', '00000000-0000-0000-0000-000000002001', '00000000-0000-0000-0000-000000000301', NULL, 1000.00); -- Owner Equity (credit)

-- 4. View: Account Balances
CREATE OR REPLACE VIEW account_balances AS
SELECT
    coa.id AS account_id,
    coa.account_name,
    coa.account_type,
    SUM(COALESCE(gll.debit,0) - COALESCE(gll.credit,0)) AS balance
FROM chart_of_accounts coa
LEFT JOIN general_ledger_lines gll ON coa.id = gll.account_id
GROUP BY coa.id, coa.account_name, coa.account_type;

-- 5. Sample Sales Transaction (Revenue Event)
-- Bank receives $500 for sales revenue
INSERT INTO bank_transactions (id, organization_id, bank_account_id, date, amount, description) VALUES (
    '00000000-0000-0000-0000-000000001002', '00000000-0000-0000-0000-000000000001', 'Bank-001', '2025-07-10', 500.00, 'Sales deposit'
);

INSERT INTO general_ledger_entries (id, organization_id, date, description, created_by, linked_transaction_id) VALUES (
    '00000000-0000-0000-0000-000000002002', '00000000-0000-0000-0000-000000000001', '2025-07-10', 'Sales revenue received', '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000001002'
);

INSERT INTO general_ledger_lines (id, entry_id, account_id, debit, credit) VALUES
    ('00000000-0000-0000-0000-000000003003', '00000000-0000-0000-0000-000000002002', '00000000-0000-0000-0000-000000000102', 500.00, NULL), -- Bank (debit)
    ('00000000-0000-0000-0000-000000003004', '00000000-0000-0000-0000-000000002002', '00000000-0000-0000-0000-000000000401', NULL, 500.00); -- Sales Revenue (credit)

-- 6. Sample Office Expense Transaction
-- Bank pays $200 for office expense
INSERT INTO bank_transactions (id, organization_id, bank_account_id, date, amount, description) VALUES (
    '00000000-0000-0000-0000-000000001003', '00000000-0000-0000-0000-000000000001', 'Bank-001', '2025-07-15', -200.00, 'Office expense payment'
);

INSERT INTO general_ledger_entries (id, organization_id, date, description, created_by, linked_transaction_id) VALUES (
    '00000000-0000-0000-0000-000000002003', '00000000-0000-0000-0000-000000000001', '2025-07-15', 'Office expense paid', '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000001003'
);

INSERT INTO general_ledger_lines (id, entry_id, account_id, debit, credit) VALUES
    ('00000000-0000-0000-0000-000000003005', '00000000-0000-0000-0000-000000002003', '00000000-0000-0000-0000-000000000501', 200.00, NULL), -- Office Expense (debit)
    ('00000000-0000-0000-0000-000000003006', '00000000-0000-0000-0000-000000002003', '00000000-0000-0000-0000-000000000102', NULL, 200.00); -- Bank (credit)

-- 7. Sample Accounts Payable Transaction
-- Record $300 office supplies purchased on credit
INSERT INTO general_ledger_entries (id, organization_id, date, description, created_by) VALUES (
    '00000000-0000-0000-0000-000000002004', '00000000-0000-0000-0000-000000000001', '2025-07-20', 'Office supplies purchased on credit', '00000000-0000-0000-0000-000000000011'
);

INSERT INTO general_ledger_lines (id, entry_id, account_id, debit, credit) VALUES
    ('00000000-0000-0000-0000-000000003007', '00000000-0000-0000-0000-000000002004', '00000000-0000-0000-0000-000000000501', 300.00, NULL), -- Office Expense (debit)
    ('00000000-0000-0000-0000-000000003008', '00000000-0000-0000-0000-000000002004', '00000000-0000-0000-0000-000000000201', NULL, 300.00); -- Accounts Payable (credit)

-- 8. Sample Payment of Accounts Payable
-- Bank pays $300 to settle accounts payable
INSERT INTO bank_transactions (id, organization_id, bank_account_id, date, amount, description) VALUES (
    '00000000-0000-0000-0000-000000001004', '00000000-0000-0000-0000-000000000001', 'Bank-001', '2025-07-25', -300.00, 'Payment of accounts payable'
);

INSERT INTO general_ledger_entries (id, organization_id, date, description, created_by, linked_transaction_id) VALUES (
    '00000000-0000-0000-0000-000000002005', '00000000-0000-0000-0000-000000000001', '2025-07-25', 'Paid accounts payable', '00000000-0000-0000-0000-000000000011', '00000000-0000-0000-0000-000000001004'
);

INSERT INTO general_ledger_lines (id, entry_id, account_id, debit, credit) VALUES
    ('00000000-0000-0000-0000-000000003009', '00000000-0000-0000-0000-000000002005', '00000000-0000-0000-0000-000000000201', 300.00, NULL), -- Accounts Payable (debit)
    ('00000000-0000-0000-0000-000000003010', '00000000-0000-0000-0000-000000002005', '00000000-0000-0000-0000-000000000102', NULL, 300.00); -- Bank (credit)

-- 9. View: Income Statement (Profit and Loss)
CREATE OR REPLACE VIEW income_statement AS
SELECT
    'Revenue' AS category,
    SUM(COALESCE(gll.credit,0) - COALESCE(gll.debit,0)) AS total
FROM chart_of_accounts coa
JOIN general_ledger_lines gll ON coa.id = gll.account_id
WHERE coa.account_type = 'Revenue'
UNION ALL
SELECT
    'Expense' AS category,
    SUM(COALESCE(gll.debit,0) - COALESCE(gll.credit,0)) AS total
FROM chart_of_accounts coa
JOIN general_ledger_lines gll ON coa.id = gll.account_id
WHERE coa.account_type = 'Expense';

-- 10. View: Balance Sheet
CREATE OR REPLACE VIEW balance_sheet AS
SELECT
    'Asset' AS category,
    SUM(COALESCE(gll.debit,0) - COALESCE(gll.credit,0)) AS total
FROM chart_of_accounts coa
JOIN general_ledger_lines gll ON coa.id = gll.account_id
WHERE coa.account_type = 'Asset'
UNION ALL
SELECT
    'Liability' AS category,
    SUM(COALESCE(gll.credit,0) - COALESCE(gll.debit,0)) AS total
FROM chart_of_accounts coa
JOIN general_ledger_lines gll ON coa.id = gll.account_id
WHERE coa.account_type = 'Liability'
UNION ALL
SELECT
    'Equity' AS category,
    SUM(COALESCE(gll.credit,0) - COALESCE(gll.debit,0)) AS total
FROM chart_of_accounts coa
JOIN general_ledger_lines gll ON coa.id = gll.account_id
WHERE coa.account_type = 'Equity';

-- 11. View: Trial Balance
CREATE OR REPLACE VIEW trial_balance AS
SELECT
    coa.account_code,
    coa.account_name,
    coa.account_type,
    SUM(COALESCE(gll.debit,0)) AS total_debit,
    SUM(COALESCE(gll.credit,0)) AS total_credit
FROM chart_of_accounts coa
LEFT JOIN general_ledger_lines gll ON coa.id = gll.account_id
GROUP BY coa.account_code, coa.account_name, coa.account_type
ORDER BY coa.account_code;

-- 12. View: Cash Flow Statement (simple)
CREATE OR REPLACE VIEW cash_flow_statement AS
SELECT
    coa.account_name,
    SUM(CASE WHEN gll.debit IS NOT NULL THEN gll.debit ELSE 0 END) AS cash_inflow,
    SUM(CASE WHEN gll.credit IS NOT NULL THEN gll.credit ELSE 0 END) AS cash_outflow
FROM chart_of_accounts coa
JOIN general_ledger_lines gll ON coa.id = gll.account_id
WHERE coa.account_type = 'Asset' AND coa.account_name IN ('Cash', 'Bank')
GROUP BY coa.account_name;

-- 12a. View: Organization Cash Flow by Month
CREATE OR REPLACE VIEW organization_monthly_cash_flow AS
SELECT
    org.id AS organization_id,
    org.name AS organization_name,
    DATE_TRUNC('month', gle.date) AS month,
    SUM(CASE WHEN coa.account_name IN ('Cash', 'Bank') AND coa.account_type = 'Asset'
             THEN COALESCE(gll.debit,0) - COALESCE(gll.credit,0) ELSE 0 END) AS net_cash_flow
FROM organizations org
LEFT JOIN chart_of_accounts coa ON org.id = coa.organization_id
LEFT JOIN general_ledger_lines gll ON coa.id = gll.account_id
LEFT JOIN general_ledger_entries gle ON gll.entry_id = gle.id
GROUP BY org.id, org.name, month
ORDER BY org.id, month;

-- 13. Utility Function: Get Account Balance by Account Code
CREATE OR REPLACE FUNCTION get_account_balance(acct_code TEXT)
RETURNS NUMERIC AS $$
DECLARE
    bal NUMERIC := 0;
BEGIN
    SELECT SUM(COALESCE(gll.debit,0) - COALESCE(gll.credit,0)) INTO bal
    FROM chart_of_accounts coa
    LEFT JOIN general_ledger_lines gll ON coa.id = gll.account_id
    WHERE coa.account_code = acct_code;
    RETURN bal;
END;
$$ LANGUAGE plpgsql;

-- 23. View: Organization Cash Position (Cash + Bank)
CREATE OR REPLACE VIEW organization_cash_position AS
SELECT
    org.id AS organization_id,
    org.name AS organization_name,
    SUM(CASE WHEN coa.account_name IN ('Cash', 'Bank') AND coa.account_type = 'Asset'
             THEN COALESCE(gll.debit,0) - COALESCE(gll.credit,0) ELSE 0 END) AS cash_position
FROM organizations org
LEFT JOIN chart_of_accounts coa ON org.id = coa.organization_id
LEFT JOIN general_ledger_lines gll ON coa.id = gll.account_id
GROUP BY org.id, org.name;

CREATE OR REPLACE FUNCTION get_org_total_by_type(org_id UUID, acct_type TEXT, start_date DATE, end_date DATE)
RETURNS NUMERIC AS $$
DECLARE
    total NUMERIC := 0;
BEGIN
    SELECT COALESCE(SUM(
        CASE WHEN acct_type = 'Revenue' THEN gll.credit - COALESCE(gll.debit,0)
             WHEN acct_type = 'Expense' THEN COALESCE(gll.debit,0) - gll.credit
             ELSE 0 END), 0)
    INTO total
    FROM general_ledger_entries gle
    JOIN general_ledger_lines gll ON gle.id = gll.entry_id
    JOIN chart_of_accounts coa ON gll.account_id = coa.id
    WHERE gle.organization_id = org_id
      AND gle.date BETWEEN start_date AND end_date
      AND coa.account_type = acct_type;
    RETURN total;
END;
$$ LANGUAGE plpgsql;

-- 25. View: Organization Expense Breakdown by Account
CREATE OR REPLACE VIEW organization_expense_breakdown AS
SELECT
    org.id AS organization_id,
    org.name AS organization_name,
    coa.account_name,
    SUM(COALESCE(gll.debit,0) - COALESCE(gll.credit,0)) AS total_expense
FROM organizations org
LEFT JOIN chart_of_accounts coa ON org.id = coa.organization_id
LEFT JOIN general_ledger_lines gll ON coa.id = gll.account_id
WHERE coa.account_type = 'Expense'
GROUP BY org.id, org.name, coa.account_name
ORDER BY org.id, total_expense DESC;

CREATE OR REPLACE FUNCTION get_top_revenue_accounts(org_id UUID, start_date DATE, end_date DATE, n INTEGER)
RETURNS TABLE(account_name TEXT, total_revenue NUMERIC) AS $$
BEGIN
    RETURN QUERY
    SELECT
        coa.account_name,
        SUM(COALESCE(gll.credit,0) - COALESCE(gll.debit,0)) AS total_revenue
    FROM general_ledger_entries gle
    JOIN general_ledger_lines gll ON gle.id = gll.entry_id
    JOIN chart_of_accounts coa ON gll.account_id = coa.id
    WHERE gle.organization_id = org_id
      AND gle.date BETWEEN start_date AND end_date
      AND coa.account_type = 'Revenue'
    GROUP BY coa.account_name
    ORDER BY total_revenue DESC
END;
$$ LANGUAGE plpgsql;

-- 27. View: Organization Revenue Breakdown by Account
CREATE OR REPLACE VIEW organization_revenue_breakdown AS
SELECT
    org.id AS organization_id,
    org.name AS organization_name,
    coa.account_name,
    SUM(COALESCE(gll.credit,0) - COALESCE(gll.debit,0)) AS total_revenue
FROM organizations org
LEFT JOIN chart_of_accounts coa ON org.id = coa.organization_id
LEFT JOIN general_ledger_lines gll ON coa.id = gll.account_id
WHERE coa.account_type = 'Revenue'
GROUP BY org.id, org.name, coa.account_name

-- 28. Utility Function: Get Organization's Monthly Net Income Trend
CREATE OR REPLACE FUNCTION get_monthly_net_income_trend(org_id UUID, start_date DATE, end_date DATE)
RETURNS TABLE(month DATE, net_income NUMERIC) AS $$
BEGIN
    RETURN QUERY
    SELECT
        DATE_TRUNC('month', gle.date) AS month,
        COALESCE(SUM(CASE WHEN coa.account_type = 'Revenue' THEN gll.credit - COALESCE(gll.debit,0)
                         WHEN coa.account_type = 'Expense' THEN COALESCE(gll.debit,0) - gll.credit
                         ELSE 0 END), 0) AS net_income
    FROM general_ledger_entries gle
    JOIN general_ledger_lines gll ON gle.id = gll.entry_id
    JOIN chart_of_accounts coa ON gll.account_id = coa.id
    WHERE gle.organization_id = org_id
      AND gle.date BETWEEN start_date AND end_date
      AND coa.account_type IN ('Revenue', 'Expense')
    GROUP BY month
    ORDER BY month;
END;
$$ LANGUAGE plpgsql;

-- 29. View: Organization Yearly Revenue and Expense Summary
CREATE OR REPLACE VIEW organization_yearly_summary AS
SELECT
    org.id AS organization_id,
    org.name AS organization_name,
    EXTRACT(YEAR FROM gle.date) AS year,
    SUM(CASE WHEN coa.account_type = 'Revenue' THEN COALESCE(gll.credit,0) - COALESCE(gll.debit,0) ELSE 0 END) AS total_revenue,
    SUM(CASE WHEN coa.account_type = 'Expense' THEN COALESCE(gll.debit,0) - COALESCE(gll.credit,0) ELSE 0 END) AS total_expense
FROM organizations org
LEFT JOIN chart_of_accounts coa ON org.id = coa.organization_id
LEFT JOIN general_ledger_lines gll ON coa.id = gll.account_id
LEFT JOIN general_ledger_entries gle ON gll.entry_id = gle.id
WHERE coa.account_type IN ('Revenue', 'Expense')
GROUP BY org.id, org.name, year
ORDER BY org.id, year;

-- 29a. Utility Function: Get Organization Equity Trend by Month
CREATE OR REPLACE FUNCTION get_organization_equity_trend(org_id UUID, start_date DATE, end_date DATE)
RETURNS TABLE(month DATE, equity NUMERIC) AS $$
BEGIN
    RETURN QUERY
    SELECT
        DATE_TRUNC('month', gle.date) AS month,
        COALESCE(SUM(CASE WHEN coa.account_type = 'Equity' THEN COALESCE(gll.credit,0) - COALESCE(gll.debit,0) ELSE 0 END), 0) AS equity
    FROM general_ledger_entries gle
    JOIN general_ledger_lines gll ON gle.id = gll.entry_id
    JOIN chart_of_accounts coa ON gll.account_id = coa.id
    WHERE gle.organization_id = org_id
      AND gle.date BETWEEN start_date AND end_date
      AND coa.account_type = 'Equity'
    GROUP BY month
    ORDER BY month;
END;
$$ LANGUAGE plpgsql;

-- 14. More Sample Data: Second Organization
INSERT INTO organizations (id, name) VALUES ('00000000-0000-0000-0000-000000000002', 'Second Org');

INSERT INTO users (id, organization_id, email, password_hash, role) VALUES (
    '00000000-0000-0000-0000-000000000012', '00000000-0000-0000-0000-000000000002', 'user2@second.com', 'hashedpassword2', 'user'
);

INSERT INTO chart_of_accounts (id, organization_id, account_name, account_type, account_code) VALUES
    ('00000000-0000-0000-0000-000000000601', '00000000-0000-0000-0000-000000000002', 'Cash', 'Asset', '1000'),
    ('00000000-0000-0000-0000-000000000602', '00000000-0000-0000-0000-000000000002', 'Bank', 'Asset', '1010'),
    ('00000000-0000-0000-0000-000000000603', '00000000-0000-0000-0000-000000000002', 'Owner Equity', 'Equity', '3000'),
    ('00000000-0000-0000-0000-000000000604', '00000000-0000-0000-0000-000000000002', 'Sales Revenue', 'Revenue', '4000'),
    ('00000000-0000-0000-0000-000000000605', '00000000-0000-0000-0000-000000000002', 'Office Expense', 'Expense', '5000');

INSERT INTO bank_transactions (id, organization_id, bank_account_id, date, amount, description) VALUES (
    '00000000-0000-0000-0000-000000001005', '00000000-0000-0000-0000-000000000002', 'Bank-002', '2025-07-05', 2000.00, 'Initial deposit for Second Org'
);

INSERT INTO general_ledger_entries (id, organization_id, date, description, created_by) VALUES (
    '00000000-0000-0000-0000-000000002006', '00000000-0000-0000-0000-000000000002', '2025-07-05', 'Initial deposit', '00000000-0000-0000-0000-000000000012'
);

INSERT INTO general_ledger_lines (id, entry_id, account_id, debit, credit) VALUES
    ('00000000-0000-0000-0000-000000003011', '00000000-0000-0000-0000-000000002006', '00000000-0000-0000-0000-000000000602', 2000.00, NULL), -- Bank (debit)
    ('00000000-0000-0000-0000-000000003012', '00000000-0000-0000-0000-000000002006', '00000000-0000-0000-0000-000000000603', NULL, 2000.00); -- Owner Equity (credit)

-- 15. View: Monthly Revenue and Expense Trends
CREATE OR REPLACE VIEW monthly_trends AS
SELECT
    DATE_TRUNC('month', gle.date) AS month,
    coa.account_type,
    SUM(CASE WHEN coa.account_type = 'Revenue' THEN COALESCE(gll.credit,0) - COALESCE(gll.debit,0)
             WHEN coa.account_type = 'Expense' THEN COALESCE(gll.debit,0) - COALESCE(gll.credit,0)
             ELSE 0 END) AS total
FROM general_ledger_entries gle
JOIN general_ledger_lines gll ON gle.id = gll.entry_id
JOIN chart_of_accounts coa ON gll.account_id = coa.id
WHERE coa.account_type IN ('Revenue', 'Expense')
GROUP BY month, coa.account_type
ORDER BY month, coa.account_type;

-- 16. Utility Function: Get Transaction Count for Organization in Date Range
CREATE OR REPLACE FUNCTION get_transaction_count(org_id UUID, start_date DATE, end_date DATE)
RETURNS INTEGER AS $$
DECLARE
    tx_count INTEGER := 0;
    SELECT COUNT(*) INTO tx_count
    FROM bank_transactions
    WHERE organization_id = org_id AND date BETWEEN start_date AND end_date;
    RETURN tx_count;
END;
$$ LANGUAGE plpgsql;

-- 17. View: Top 5 Expense Accounts by Total Amount
CREATE OR REPLACE VIEW top_expenses AS
SELECT
    coa.account_name,
    SUM(COALESCE(gll.debit,0) - COALESCE(gll.credit,0)) AS total_expense
FROM chart_of_accounts coa
JOIN general_ledger_lines gll ON coa.id = gll.account_id
GROUP BY coa.account_name
ORDER BY total_expense DESC
LIMIT 5;

-- 17a. Utility Function: Get Top N Expense Accounts for Organization in Date Range
CREATE OR REPLACE FUNCTION get_top_expense_accounts(org_id UUID, start_date DATE, end_date DATE, n INTEGER)
RETURNS TABLE(account_name TEXT, total_expense NUMERIC) AS $$
BEGIN
    RETURN QUERY
    SELECT
        coa.account_name,
        SUM(COALESCE(gll.debit,0) - COALESCE(gll.credit,0)) AS total_expense
    FROM general_ledger_entries gle
    JOIN general_ledger_lines gll ON gle.id = gll.entry_id
    JOIN chart_of_accounts coa ON gll.account_id = coa.id
    WHERE gle.organization_id = org_id
      AND gle.date BETWEEN start_date AND end_date
      AND coa.account_type = 'Expense'
    ORDER BY total_expense DESC
    LIMIT n;
END;
$$ LANGUAGE plpgsql;

-- 18. Utility Function: Get Net Income for Organization in Date Range
CREATE OR REPLACE FUNCTION get_net_income(org_id UUID, start_date DATE, end_date DATE)
RETURNS NUMERIC AS $$
DECLARE
    net_income NUMERIC := 0;
BEGIN
    SELECT
        COALESCE(SUM(CASE WHEN coa.account_type = 'Revenue' THEN gll.credit - COALESCE(gll.debit,0)
                         WHEN coa.account_type = 'Expense' THEN COALESCE(gll.debit,0) - gll.credit
                         ELSE 0 END), 0)
    INTO net_income
    FROM general_ledger_entries gle
    JOIN general_ledger_lines gll ON gle.id = gll.entry_id
    JOIN chart_of_accounts coa ON gll.account_id = coa.id
    WHERE gle.organization_id = org_id
      AND gle.date BETWEEN start_date AND end_date
      AND coa.account_type IN ('Revenue', 'Expense');
    RETURN net_income;
END;
$$ LANGUAGE plpgsql;

-- 19. View: Organization-Level Financial Summary
CREATE OR REPLACE VIEW organization_summary AS
SELECT
    org.id AS organization_id,
    org.name AS organization_name,
    SUM(CASE WHEN coa.account_type = 'Asset' THEN COALESCE(gll.debit,0) - COALESCE(gll.credit,0) ELSE 0 END) AS total_assets,
    SUM(CASE WHEN coa.account_type = 'Liability' THEN COALESCE(gll.credit,0) - COALESCE(gll.debit,0) ELSE 0 END) AS total_liabilities,
    SUM(CASE WHEN coa.account_type = 'Equity' THEN COALESCE(gll.credit,0) - COALESCE(gll.debit,0) ELSE 0 END) AS total_equity,
    SUM(CASE WHEN coa.account_type = 'Revenue' THEN COALESCE(gll.credit,0) - COALESCE(gll.debit,0) ELSE 0 END) AS total_revenue,
    SUM(CASE WHEN coa.account_type = 'Expense' THEN COALESCE(gll.debit,0) - COALESCE(gll.credit,0) ELSE 0 END) AS total_expense
FROM organizations org
LEFT JOIN chart_of_accounts coa ON org.id = coa.organization_id
LEFT JOIN general_ledger_lines gll ON coa.id = gll.account_id
GROUP BY org.id, org.name;

-- 20. Utility Function: Get Account Balance for Organization and Account Code
CREATE OR REPLACE FUNCTION get_org_account_balance(org_id UUID, acct_code TEXT)
RETURNS NUMERIC AS $$
DECLARE
    bal NUMERIC := 0;
BEGIN
    SELECT SUM(COALESCE(gll.debit,0) - COALESCE(gll.credit,0)) INTO bal
    FROM chart_of_accounts coa
    LEFT JOIN general_ledger_lines gll ON coa.id = gll.account_id
    WHERE coa.organization_id = org_id AND coa.account_code = acct_code;
    RETURN bal;
END;
$$ LANGUAGE plpgsql;

-- 21. View: Organization Net Worth (Assets - Liabilities)
CREATE OR REPLACE VIEW organization_net_worth AS
SELECT
    org.id AS organization_id,
    org.name AS organization_name,
    SUM(CASE WHEN coa.account_type = 'Asset' THEN COALESCE(gll.debit,0) - COALESCE(gll.credit,0) ELSE 0 END)
      - SUM(CASE WHEN coa.account_type = 'Liability' THEN COALESCE(gll.credit,0) - COALESCE(gll.debit,0) ELSE 0 END)
      AS net_worth
FROM organizations org
LEFT JOIN chart_of_accounts coa ON org.id = coa.organization_id
LEFT JOIN general_ledger_lines gll ON coa.id = gll.account_id
GROUP BY org.id, org.name;

-- 22. Utility Function: Get Total Debits and Credits for Account in Date Range
CREATE OR REPLACE FUNCTION get_account_totals(acct_code TEXT, start_date DATE, end_date DATE)
RETURNS TABLE(total_debit NUMERIC, total_credit NUMERIC) AS $$
BEGIN
    RETURN QUERY
    SELECT
        COALESCE(SUM(gll.debit),0) AS total_debit,
        COALESCE(SUM(gll.credit),0) AS total_credit
    FROM chart_of_accounts coa
    JOIN general_ledger_lines gll ON coa.id = gll.account_id
    JOIN general_ledger_entries gle ON gll.entry_id = gle.id
    WHERE coa.account_code = acct_code
      AND gle.date BETWEEN start_date AND end_date;
END;
$$ LANGUAGE plpgsql;

-- 24. View: Organization Monthly Revenue and Expense Summary
CREATE OR REPLACE VIEW organization_monthly_summary AS
SELECT
    org.id AS organization_id,
    org.name AS organization_name,
    DATE_TRUNC('month', gle.date) AS month,
    SUM(CASE WHEN coa.account_type = 'Revenue' THEN COALESCE(gll.credit,0) - COALESCE(gll.debit,0) ELSE 0 END) AS total_revenue,
    SUM(CASE WHEN coa.account_type = 'Expense' THEN COALESCE(gll.debit,0) - COALESCE(gll.credit,0) ELSE 0 END) AS total_expense
FROM organizations org
LEFT JOIN chart_of_accounts coa ON org.id = coa.organization_id
LEFT JOIN general_ledger_lines gll ON coa.id = gll.account_id
LEFT JOIN general_ledger_entries gle ON gll.entry_id = gle.id
WHERE coa.account_type IN ('Revenue', 'Expense')
GROUP BY org.id, org.name, month
ORDER BY org.id, month;

-- 25. View: Organization Yearly Revenue and Expense Summary
CREATE OR REPLACE VIEW organization_yearly_summary AS
SELECT
    org.id AS organization_id,
    org.name AS organization_name,
    EXTRACT(YEAR FROM gle.date) AS year,
    SUM(CASE WHEN coa.account_type = 'Revenue' THEN COALESCE(gll.credit,0) - COALESCE(gll.debit,0) ELSE 0 END) AS total_revenue,
    SUM(CASE WHEN coa.account_type = 'Expense' THEN COALESCE(gll.debit,0) - COALESCE(gll.credit,0) ELSE 0 END) AS total_expense
FROM organizations org
LEFT JOIN chart_of_accounts coa ON org.id = coa.organization_id
LEFT JOIN general_ledger_lines gll ON coa.id = gll.account_id
LEFT JOIN general_ledger_entries gle ON gll.entry_id = gle.id
WHERE coa.account_type IN ('Revenue', 'Expense')
GROUP BY org.id, org.name, year
ORDER BY org.id, year;

-- 26. Utility Function: Get Organization's Monthly Net Income Trend
CREATE OR REPLACE FUNCTION get_monthly_net_income_trend(org_id UUID, start_date DATE, end_date DATE)
RETURNS TABLE(month DATE, net_income NUMERIC) AS $$
BEGIN
    RETURN QUERY
    SELECT
        DATE_TRUNC('month', gle.date) AS month,
        COALESCE(SUM(CASE WHEN coa.account_type = 'Revenue' THEN gll.credit - COALESCE(gll.debit,0)
                         WHEN coa.account_type = 'Expense' THEN COALESCE(gll.debit,0) - gll.credit
                         ELSE 0 END), 0) AS net_income
    FROM general_ledger_entries gle
    JOIN general_ledger_lines gll ON gle.id = gll.entry_id
    JOIN chart_of_accounts coa ON gll.account_id = coa.id
    WHERE gle.organization_id = org_id
      AND gle.date BETWEEN start_date AND end_date
      AND coa.account_type IN ('Revenue', 'Expense')
    GROUP BY month
    ORDER BY month;
END;
$$ LANGUAGE plpgsql;

-- 27. View: Organization Revenue Breakdown by Account
CREATE OR REPLACE VIEW organization_revenue_breakdown AS
SELECT
    org.id AS organization_id,
    org.name AS organization_name,
    coa.account_name,
    SUM(COALESCE(gll.credit,0) - COALESCE(gll.debit,0)) AS total_revenue
FROM organizations org
LEFT JOIN chart_of_accounts coa ON org.id = coa.organization_id
LEFT JOIN general_ledger_lines gll ON coa.id = gll.account_id
WHERE coa.account_type = 'Revenue'
GROUP BY org.id, org.name, coa.account_name
ORDER BY org.id, total_revenue DESC;

-- 28. Utility Function: Get Organization's Account Balance History
CREATE OR REPLACE FUNCTION get_account_balance_history(org_id UUID, acct_code TEXT, start_date DATE, end_date DATE)
RETURNS TABLE(balance_date DATE, balance NUMERIC) AS $$
BEGIN
    RETURN QUERY
    SELECT
        gle.date AS balance_date,
        SUM(COALESCE(gll.debit,0) - COALESCE(gll.credit,0)) AS balance
    FROM chart_of_accounts coa
    JOIN general_ledger_lines gll ON coa.id = gll.account_id
    JOIN general_ledger_entries gle ON gll.entry_id = gle.id
    WHERE coa.organization_id = org_id
      AND coa.account_code = acct_code
      AND gle.date BETWEEN start_date AND end_date
    GROUP BY gle.date
    ORDER BY gle.date;
END;
$$ LANGUAGE plpgsql;
