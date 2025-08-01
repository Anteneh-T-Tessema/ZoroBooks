import { Migration } from '@mikro-orm/migrations';

export class Migration20250130000001_CreateExpenseManagementTables extends Migration {

  async up(): Promise<void> {
    // Create expense_category table
    this.addSql(`
      CREATE TABLE expense_category (
        id VARCHAR(255) PRIMARY KEY,
        name VARCHAR(255) NOT NULL,
        description TEXT,
        parent_category_id VARCHAR(255),
        organization_id VARCHAR(255) NOT NULL,
        is_active BOOLEAN DEFAULT TRUE,
        allow_subcategories BOOLEAN DEFAULT TRUE,
        requires_receipt BOOLEAN DEFAULT FALSE,
        max_amount DECIMAL(10,2),
        gl_account_code VARCHAR(50),
        tax_deductible BOOLEAN DEFAULT FALSE,
        custom_fields JSON,
        policy_rules JSON,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        
        INDEX idx_expense_category_org_name (organization_id, name),
        INDEX idx_expense_category_org_active (organization_id, is_active),
        INDEX idx_expense_category_name (name),
        INDEX idx_expense_category_parent (parent_category_id),
        
        FOREIGN KEY (parent_category_id) REFERENCES expense_category(id) ON DELETE SET NULL,
        FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
      );
    `);

    // Create expense table
    this.addSql(`
      CREATE TABLE expense (
        id VARCHAR(255) PRIMARY KEY,
        organization_id VARCHAR(255) NOT NULL,
        employee_id VARCHAR(255) NOT NULL,
        category_id VARCHAR(255) NOT NULL,
        subcategory_id VARCHAR(255),
        amount DECIMAL(10,2) NOT NULL,
        currency VARCHAR(3) NOT NULL,
        exchange_rate DECIMAL(10,6),
        base_amount DECIMAL(10,2) NOT NULL,
        description TEXT NOT NULL,
        business_purpose TEXT NOT NULL,
        expense_date DATE NOT NULL,
        submitted_date DATETIME,
        status ENUM('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'PAID', 'REIMBURSED') DEFAULT 'DRAFT',
        approval_workflow_id VARCHAR(255),
        current_approval_step INT,
        attachment_ids JSON DEFAULT ('[]'),
        merchant_name VARCHAR(255),
        merchant_category VARCHAR(100),
        location JSON,
        payment_method ENUM('CASH', 'CREDIT_CARD', 'DEBIT_CARD', 'BANK_TRANSFER', 'OTHER') NOT NULL,
        card_last4 VARCHAR(4),
        is_personal BOOLEAN DEFAULT FALSE,
        is_billable BOOLEAN DEFAULT FALSE,
        client_id VARCHAR(255),
        project_id VARCHAR(255),
        tags JSON DEFAULT ('[]'),
        custom_fields JSON DEFAULT ('{}'),
        policy_violations JSON DEFAULT ('[]'),
        reimbursement_id VARCHAR(255),
        journal_entry_id VARCHAR(255),
        mileage_distance DECIMAL(10,2),
        mileage_rate DECIMAL(10,4),
        vehicle_id VARCHAR(255),
        trip_details JSON,
        ai_category_confidence DECIMAL(3,2),
        ai_suggested_category_id VARCHAR(255),
        ai_extracted_data JSON,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        
        INDEX idx_expense_org_employee (organization_id, employee_id),
        INDEX idx_expense_org_status (organization_id, status),
        INDEX idx_expense_org_date (organization_id, expense_date),
        INDEX idx_expense_org_category (organization_id, category_id),
        INDEX idx_expense_org_submitted (organization_id, submitted_date),
        INDEX idx_expense_base_amount (base_amount),
        INDEX idx_expense_merchant (merchant_name),
        INDEX idx_expense_personal (is_personal),
        INDEX idx_expense_billable (is_billable),
        INDEX idx_expense_client (client_id),
        INDEX idx_expense_project (project_id),
        
        FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
        FOREIGN KEY (employee_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (category_id) REFERENCES expense_category(id) ON DELETE RESTRICT,
        FOREIGN KEY (subcategory_id) REFERENCES expense_category(id) ON DELETE SET NULL
      );
    `);

    // Create receipt table
    this.addSql(`
      CREATE TABLE receipt (
        id VARCHAR(255) PRIMARY KEY,
        organization_id VARCHAR(255) NOT NULL,
        expense_id VARCHAR(255) NOT NULL,
        uploaded_by VARCHAR(255) NOT NULL,
        file_name VARCHAR(255) NOT NULL,
        original_file_name VARCHAR(255) NOT NULL,
        file_path VARCHAR(500) NOT NULL,
        file_size BIGINT NOT NULL,
        mime_type VARCHAR(100) NOT NULL,
        type ENUM('PAPER', 'DIGITAL', 'EMAIL', 'MOBILE_CAPTURE') NOT NULL,
        status ENUM('UPLOADED', 'PROCESSING', 'PROCESSED', 'FAILED', 'VERIFIED') DEFAULT 'UPLOADED',
        ocr_data JSON,
        image_metadata JSON,
        thumbnail_path VARCHAR(500),
        compressed_path VARCHAR(500),
        duplicate_analysis JSON,
        validation_results JSON,
        processed_at DATETIME,
        verified_at DATETIME,
        verified_by VARCHAR(255),
        notes TEXT,
        custom_fields JSON DEFAULT ('{}'),
        uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        
        INDEX idx_receipt_org_expense (organization_id, expense_id),
        INDEX idx_receipt_org_uploader (organization_id, uploaded_by),
        INDEX idx_receipt_org_status (organization_id, status),
        INDEX idx_receipt_org_uploaded (organization_id, uploaded_at),
        INDEX idx_receipt_status (status),
        
        FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
        FOREIGN KEY (expense_id) REFERENCES expense(id) ON DELETE CASCADE,
        FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE CASCADE
      );
    `);

    // Create approval_workflow table
    this.addSql(`
      CREATE TABLE approval_workflow (
        id VARCHAR(255) PRIMARY KEY,
        organization_id VARCHAR(255) NOT NULL,
        name VARCHAR(255) NOT NULL,
        description TEXT,
        is_active BOOLEAN DEFAULT TRUE,
        status ENUM('ACTIVE', 'INACTIVE', 'DRAFT') DEFAULT 'ACTIVE',
        priority INT DEFAULT 1,
        trigger_conditions JSON NOT NULL,
        escalation_rules JSON,
        notification_settings JSON,
        custom_fields JSON DEFAULT ('{}'),
        created_by VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        
        INDEX idx_approval_workflow_org_active (organization_id, is_active),
        INDEX idx_approval_workflow_org_priority (organization_id, priority),
        INDEX idx_approval_workflow_created_by (created_by),
        
        FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
      );
    `);

    // Create approval_workflow_step table
    this.addSql(`
      CREATE TABLE approval_workflow_step (
        id VARCHAR(255) PRIMARY KEY,
        workflow_id VARCHAR(255) NOT NULL,
        step_number INT NOT NULL,
        step_name VARCHAR(255) NOT NULL,
        description TEXT,
        approver_id VARCHAR(255) NOT NULL,
        approver_name VARCHAR(255) NOT NULL,
        approver_email VARCHAR(255) NOT NULL,
        approver_role VARCHAR(100),
        is_optional BOOLEAN DEFAULT FALSE,
        allow_delegation BOOLEAN DEFAULT FALSE,
        allow_parallel_approval BOOLEAN DEFAULT FALSE,
        timeout_hours INT,
        approval_criteria JSON,
        auto_approval_rules JSON,
        custom_fields JSON DEFAULT ('{}'),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        
        INDEX idx_workflow_step_workflow_step (workflow_id, step_number),
        INDEX idx_workflow_step_approver (approver_id),
        UNIQUE KEY unique_workflow_step (workflow_id, step_number),
        
        FOREIGN KEY (workflow_id) REFERENCES approval_workflow(id) ON DELETE CASCADE,
        FOREIGN KEY (approver_id) REFERENCES users(id) ON DELETE CASCADE
      );
    `);

    // Create expense_approval table
    this.addSql(`
      CREATE TABLE expense_approval (
        id VARCHAR(255) PRIMARY KEY,
        organization_id VARCHAR(255) NOT NULL,
        expense_id VARCHAR(255) NOT NULL,
        workflow_instance_id VARCHAR(255) NOT NULL,
        step_number INT NOT NULL,
        step_name VARCHAR(255) NOT NULL,
        approver_id VARCHAR(255) NOT NULL,
        approver_name VARCHAR(255) NOT NULL,
        approver_email VARCHAR(255) NOT NULL,
        status ENUM('PENDING', 'APPROVED', 'REJECTED', 'DELEGATED', 'ESCALATED', 'EXPIRED') DEFAULT 'PENDING',
        comments TEXT,
        processed_at DATETIME,
        delegated_to VARCHAR(255),
        delegated_at DATETIME,
        delegation_reason TEXT,
        escalated_to VARCHAR(255),
        escalated_at DATETIME,
        escalation_reason TEXT,
        due_date DATETIME,
        reminder_sent_at DATETIME,
        reminder_count INT DEFAULT 0,
        last_action ENUM('APPROVE', 'REJECT', 'DELEGATE', 'REQUEST_INFO', 'ESCALATE'),
        approval_criteria JSON,
        metadata JSON,
        attachments JSON DEFAULT ('[]'),
        custom_fields JSON DEFAULT ('{}'),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        
        INDEX idx_expense_approval_org_expense (organization_id, expense_id),
        INDEX idx_expense_approval_org_approver (organization_id, approver_id),
        INDEX idx_expense_approval_org_status (organization_id, status),
        INDEX idx_expense_approval_org_step (organization_id, step_number),
        INDEX idx_expense_approval_org_due (organization_id, due_date),
        INDEX idx_expense_approval_status (status),
        INDEX idx_expense_approval_due_date (due_date),
        
        FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
        FOREIGN KEY (expense_id) REFERENCES expense(id) ON DELETE CASCADE,
        FOREIGN KEY (approver_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (delegated_to) REFERENCES users(id) ON DELETE SET NULL,
        FOREIGN KEY (escalated_to) REFERENCES users(id) ON DELETE SET NULL
      );
    `);

    // Create expense_report table
    this.addSql(`
      CREATE TABLE expense_report (
        id VARCHAR(255) PRIMARY KEY,
        organization_id VARCHAR(255) NOT NULL,
        employee_id VARCHAR(255) NOT NULL,
        report_name VARCHAR(255) NOT NULL,
        description TEXT,
        type ENUM('EXPENSE_REPORT', 'MILEAGE_REPORT', 'TRAVEL_REPORT', 'MIXED_REPORT') NOT NULL,
        status ENUM('DRAFT', 'SUBMITTED', 'APPROVED', 'REJECTED', 'PAID', 'CLOSED') DEFAULT 'DRAFT',
        report_period_start DATE NOT NULL,
        report_period_end DATE NOT NULL,
        total_amount DECIMAL(10,2) DEFAULT 0,
        total_reimbursable_amount DECIMAL(10,2) DEFAULT 0,
        total_non_reimbursable_amount DECIMAL(10,2) DEFAULT 0,
        total_mileage_amount DECIMAL(10,2) DEFAULT 0,
        expense_count INT DEFAULT 0,
        category_breakdown JSON DEFAULT ('{}'),
        policy_violations JSON DEFAULT ('[]'),
        submitted_date DATETIME,
        approved_date DATETIME,
        approved_by VARCHAR(255),
        rejected_date DATETIME,
        rejected_by VARCHAR(255),
        rejection_reason TEXT,
        paid_date DATETIME,
        payment_reference VARCHAR(255),
        reimbursement_id VARCHAR(255),
        approval_workflow JSON,
        attachments JSON DEFAULT ('[]'),
        custom_fields JSON DEFAULT ('{}'),
        notes TEXT,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        
        INDEX idx_expense_report_org_employee (organization_id, employee_id),
        INDEX idx_expense_report_org_status (organization_id, status),
        INDEX idx_expense_report_org_submitted (organization_id, submitted_date),
        INDEX idx_expense_report_org_period (organization_id, report_period_start),
        INDEX idx_expense_report_status (status),
        
        FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
        FOREIGN KEY (employee_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL,
        FOREIGN KEY (rejected_by) REFERENCES users(id) ON DELETE SET NULL
      );
    `);

    // Add report_id to expense table
    this.addSql(`
      ALTER TABLE expense 
      ADD COLUMN report_id VARCHAR(255),
      ADD INDEX idx_expense_report (report_id),
      ADD FOREIGN KEY (report_id) REFERENCES expense_report(id) ON DELETE SET NULL;
    `);

    // Create expense policy table
    this.addSql(`
      CREATE TABLE expense_policy (
        id VARCHAR(255) PRIMARY KEY,
        organization_id VARCHAR(255) NOT NULL,
        name VARCHAR(255) NOT NULL,
        description TEXT,
        is_active BOOLEAN DEFAULT TRUE,
        policy_type ENUM('AMOUNT_LIMIT', 'CATEGORY_RESTRICTION', 'RECEIPT_REQUIREMENT', 'APPROVAL_THRESHOLD', 'CUSTOM') NOT NULL,
        conditions JSON NOT NULL,
        actions JSON NOT NULL,
        severity ENUM('LOW', 'MEDIUM', 'HIGH') DEFAULT 'MEDIUM',
        auto_enforce BOOLEAN DEFAULT TRUE,
        notification_settings JSON,
        custom_fields JSON DEFAULT ('{}'),
        created_by VARCHAR(255) NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        
        INDEX idx_expense_policy_org_active (organization_id, is_active),
        INDEX idx_expense_policy_org_type (organization_id, policy_type),
        INDEX idx_expense_policy_created_by (created_by),
        
        FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
        FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE CASCADE
      );
    `);

    // Create mileage_rate table
    this.addSql(`
      CREATE TABLE mileage_rate (
        id VARCHAR(255) PRIMARY KEY,
        organization_id VARCHAR(255) NOT NULL,
        name VARCHAR(255) NOT NULL,
        rate_per_mile DECIMAL(10,4) NOT NULL,
        currency VARCHAR(3) NOT NULL,
        vehicle_type VARCHAR(100),
        effective_date DATE NOT NULL,
        end_date DATE,
        is_active BOOLEAN DEFAULT TRUE,
        is_default BOOLEAN DEFAULT FALSE,
        description TEXT,
        custom_fields JSON DEFAULT ('{}'),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        
        INDEX idx_mileage_rate_org_active (organization_id, is_active),
        INDEX idx_mileage_rate_org_effective (organization_id, effective_date),
        INDEX idx_mileage_rate_org_default (organization_id, is_default),
        
        FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE
      );
    `);

    // Create expense_attachment table
    this.addSql(`
      CREATE TABLE expense_attachment (
        id VARCHAR(255) PRIMARY KEY,
        organization_id VARCHAR(255) NOT NULL,
        expense_id VARCHAR(255) NOT NULL,
        file_name VARCHAR(255) NOT NULL,
        original_file_name VARCHAR(255) NOT NULL,
        file_path VARCHAR(500) NOT NULL,
        file_size BIGINT NOT NULL,
        mime_type VARCHAR(100) NOT NULL,
        attachment_type ENUM('RECEIPT', 'INVOICE', 'SUPPORTING_DOCUMENT', 'OTHER') DEFAULT 'OTHER',
        uploaded_by VARCHAR(255) NOT NULL,
        description TEXT,
        custom_fields JSON DEFAULT ('{}'),
        uploaded_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        
        INDEX idx_expense_attachment_org_expense (organization_id, expense_id),
        INDEX idx_expense_attachment_org_uploader (organization_id, uploaded_by),
        INDEX idx_expense_attachment_type (attachment_type),
        
        FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
        FOREIGN KEY (expense_id) REFERENCES expense(id) ON DELETE CASCADE,
        FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE CASCADE
      );
    `);
  }

  async down(): Promise<void> {
    // Drop tables in reverse order to handle foreign key constraints
    this.addSql('DROP TABLE IF EXISTS expense_attachment;');
    this.addSql('DROP TABLE IF EXISTS mileage_rate;');
    this.addSql('DROP TABLE IF EXISTS expense_policy;');
    this.addSql('ALTER TABLE expense DROP FOREIGN KEY expense_report_id_foreign;');
    this.addSql('ALTER TABLE expense DROP COLUMN report_id;');
    this.addSql('DROP TABLE IF EXISTS expense_report;');
    this.addSql('DROP TABLE IF EXISTS expense_approval;');
    this.addSql('DROP TABLE IF EXISTS approval_workflow_step;');
    this.addSql('DROP TABLE IF EXISTS approval_workflow;');
    this.addSql('DROP TABLE IF EXISTS receipt;');
    this.addSql('DROP TABLE IF EXISTS expense;');
    this.addSql('DROP TABLE IF EXISTS expense_category;');
  }
}