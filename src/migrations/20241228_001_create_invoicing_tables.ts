import { Migration } from '@mikro-orm/migrations';

export class Migration20241228001 extends Migration {

  async up(): Promise<void> {
    // Create customers table
    this.addSql(`
      CREATE TABLE customers (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        customer_number VARCHAR(50) NOT NULL,
        company_name VARCHAR(255),
        contact_name VARCHAR(255) NOT NULL,
        email VARCHAR(255) NOT NULL,
        phone VARCHAR(50),
        billing_address JSONB NOT NULL,
        shipping_address JSONB,
        payment_terms VARCHAR(50) NOT NULL DEFAULT 'Net 30',
        credit_limit DECIMAL(15,2),
        tax_exempt BOOLEAN NOT NULL DEFAULT FALSE,
        tax_id VARCHAR(50),
        currency VARCHAR(3) NOT NULL DEFAULT 'USD',
        portal_access BOOLEAN NOT NULL DEFAULT TRUE,
        portal_password_hash VARCHAR(255),
        portal_last_login TIMESTAMP WITH TIME ZONE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        
        CONSTRAINT customers_organization_number_unique UNIQUE (organization_id, customer_number),
        CONSTRAINT customers_organization_email_unique UNIQUE (organization_id, email),
        CONSTRAINT customers_credit_limit_positive CHECK (credit_limit IS NULL OR credit_limit >= 0)
      );
    `);

    // Create invoice templates table
    this.addSql(`
      CREATE TABLE invoice_templates (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
        name VARCHAR(255) NOT NULL,
        is_default BOOLEAN NOT NULL DEFAULT FALSE,
        template_data JSONB NOT NULL,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        
        CONSTRAINT templates_organization_name_unique UNIQUE (organization_id, name)
      );
    `);

    // Create invoices table
    this.addSql(`
      CREATE TABLE invoices (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        invoice_number VARCHAR(50) NOT NULL,
        customer_id UUID NOT NULL REFERENCES customers(id),
        organization_id UUID NOT NULL REFERENCES organizations(id),
        template_id UUID REFERENCES invoice_templates(id),
        status VARCHAR(20) NOT NULL DEFAULT 'DRAFT',
        issue_date DATE NOT NULL,
        due_date DATE NOT NULL,
        subtotal DECIMAL(15,2) NOT NULL,
        tax_amount DECIMAL(15,2) NOT NULL DEFAULT 0,
        total DECIMAL(15,2) NOT NULL,
        currency VARCHAR(3) NOT NULL DEFAULT 'USD',
        exchange_rate DECIMAL(10,6),
        payment_terms VARCHAR(50) NOT NULL DEFAULT 'Net 30',
        notes TEXT,
        internal_notes TEXT,
        pdf_url TEXT,
        sent_at TIMESTAMP WITH TIME ZONE,
        viewed_at TIMESTAMP WITH TIME ZONE,
        paid_at TIMESTAMP WITH TIME ZONE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        
        CONSTRAINT invoices_organization_number_unique UNIQUE (organization_id, invoice_number),
        CONSTRAINT invoices_total_positive CHECK (total >= 0),
        CONSTRAINT invoices_due_after_issue CHECK (due_date >= issue_date),
        CONSTRAINT invoices_status_valid CHECK (status IN ('DRAFT', 'SENT', 'VIEWED', 'PAID', 'PARTIALLY_PAID', 'OVERDUE', 'CANCELLED'))
      );
    `);

    // Create invoice line items table
    this.addSql(`
      CREATE TABLE invoice_line_items (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        invoice_id UUID NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
        description TEXT NOT NULL,
        quantity DECIMAL(10,3) NOT NULL DEFAULT 1,
        unit_price DECIMAL(15,2) NOT NULL,
        tax_rate DECIMAL(5,4) NOT NULL DEFAULT 0,
        total DECIMAL(15,2) NOT NULL,
        account_id UUID REFERENCES chart_of_account(id),
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        
        CONSTRAINT line_items_quantity_positive CHECK (quantity > 0),
        CONSTRAINT line_items_unit_price_positive CHECK (unit_price >= 0),
        CONSTRAINT line_items_total_positive CHECK (total >= 0)
      );
    `);

    // Create payments table
    this.addSql(`
      CREATE TABLE payments (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        invoice_id UUID NOT NULL REFERENCES invoices(id),
        customer_id UUID NOT NULL REFERENCES customers(id),
        organization_id UUID NOT NULL REFERENCES organizations(id),
        amount DECIMAL(15,2) NOT NULL,
        currency VARCHAR(3) NOT NULL DEFAULT 'USD',
        payment_method JSONB NOT NULL,
        payment_processor VARCHAR(50) NOT NULL,
        processor_transaction_id VARCHAR(255) NOT NULL,
        processor_fee DECIMAL(15,2) DEFAULT 0,
        net_amount DECIMAL(15,2) NOT NULL,
        status VARCHAR(20) NOT NULL DEFAULT 'PENDING',
        processed_at TIMESTAMP WITH TIME ZONE,
        journal_entry_id UUID REFERENCES general_ledger_entry(id),
        failure_reason TEXT,
        metadata JSONB,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        
        CONSTRAINT payments_amount_positive CHECK (amount > 0),
        CONSTRAINT payments_net_amount_positive CHECK (net_amount >= 0),
        CONSTRAINT payments_status_valid CHECK (status IN ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'REFUNDED', 'PARTIALLY_REFUNDED'))
      );
    `);

    // Create recurring invoices table
    this.addSql(`
      CREATE TABLE recurring_invoices (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        organization_id UUID NOT NULL REFERENCES organizations(id),
        customer_id UUID NOT NULL REFERENCES customers(id),
        template_invoice_id UUID REFERENCES invoices(id),
        name VARCHAR(255) NOT NULL,
        frequency VARCHAR(20) NOT NULL,
        interval_count INTEGER NOT NULL DEFAULT 1,
        start_date DATE NOT NULL,
        end_date DATE,
        next_invoice_date DATE NOT NULL,
        last_invoice_date DATE,
        total_invoices_created INTEGER NOT NULL DEFAULT 0,
        max_invoices INTEGER,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        auto_send BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        
        CONSTRAINT recurring_frequency_valid CHECK (frequency IN ('DAILY', 'WEEKLY', 'MONTHLY', 'QUARTERLY', 'YEARLY')),
        CONSTRAINT recurring_interval_positive CHECK (interval_count > 0),
        CONSTRAINT recurring_end_after_start CHECK (end_date IS NULL OR end_date >= start_date)
      );
    `);

    // Create payment links table for secure payment processing
    this.addSql(`
      CREATE TABLE payment_links (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        invoice_id UUID NOT NULL REFERENCES invoices(id),
        token VARCHAR(255) NOT NULL UNIQUE,
        expires_at TIMESTAMP WITH TIME ZONE NOT NULL,
        is_active BOOLEAN NOT NULL DEFAULT TRUE,
        max_uses INTEGER DEFAULT 1,
        current_uses INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
        
        CONSTRAINT payment_links_max_uses_positive CHECK (max_uses IS NULL OR max_uses > 0),
        CONSTRAINT payment_links_current_uses_non_negative CHECK (current_uses >= 0)
      );
    `);

    // Create indexes for performance
    this.addSql('CREATE INDEX idx_customers_organization ON customers(organization_id);');
    this.addSql('CREATE INDEX idx_customers_email ON customers(email);');
    this.addSql('CREATE INDEX idx_customers_customer_number ON customers(customer_number);');
    
    this.addSql('CREATE INDEX idx_invoices_customer ON invoices(customer_id);');
    this.addSql('CREATE INDEX idx_invoices_organization ON invoices(organization_id);');
    this.addSql('CREATE INDEX idx_invoices_status ON invoices(status);');
    this.addSql('CREATE INDEX idx_invoices_due_date ON invoices(due_date);');
    this.addSql('CREATE INDEX idx_invoices_issue_date ON invoices(issue_date);');
    this.addSql('CREATE INDEX idx_invoices_number ON invoices(invoice_number);');
    
    this.addSql('CREATE INDEX idx_line_items_invoice ON invoice_line_items(invoice_id);');
    this.addSql('CREATE INDEX idx_line_items_account ON invoice_line_items(account_id);');
    
    this.addSql('CREATE INDEX idx_payments_invoice ON payments(invoice_id);');
    this.addSql('CREATE INDEX idx_payments_customer ON payments(customer_id);');
    this.addSql('CREATE INDEX idx_payments_organization ON payments(organization_id);');
    this.addSql('CREATE INDEX idx_payments_status ON payments(status);');
    this.addSql('CREATE INDEX idx_payments_processor_transaction ON payments(processor_transaction_id);');
    
    this.addSql('CREATE INDEX idx_recurring_invoices_organization ON recurring_invoices(organization_id);');
    this.addSql('CREATE INDEX idx_recurring_invoices_customer ON recurring_invoices(customer_id);');
    this.addSql('CREATE INDEX idx_recurring_invoices_next_date ON recurring_invoices(next_invoice_date);');
    this.addSql('CREATE INDEX idx_recurring_invoices_active ON recurring_invoices(is_active);');
    
    this.addSql('CREATE INDEX idx_payment_links_token ON payment_links(token);');
    this.addSql('CREATE INDEX idx_payment_links_invoice ON payment_links(invoice_id);');
    this.addSql('CREATE INDEX idx_payment_links_expires ON payment_links(expires_at);');
  }

  async down(): Promise<void> {
    this.addSql('DROP TABLE IF EXISTS payment_links CASCADE;');
    this.addSql('DROP TABLE IF EXISTS recurring_invoices CASCADE;');
    this.addSql('DROP TABLE IF EXISTS payments CASCADE;');
    this.addSql('DROP TABLE IF EXISTS invoice_line_items CASCADE;');
    this.addSql('DROP TABLE IF EXISTS invoices CASCADE;');
    this.addSql('DROP TABLE IF EXISTS invoice_templates CASCADE;');
    this.addSql('DROP TABLE IF EXISTS customers CASCADE;');
  }
}