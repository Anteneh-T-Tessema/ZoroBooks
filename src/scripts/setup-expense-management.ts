import { MikroORM } from '@mikro-orm/core';
import config from '../mikro-orm.config';
import { ExpenseManagementSeeder } from '../seeds/ExpenseManagementSeeder';

async function setupExpenseManagement() {
  console.log('🚀 Setting up Expense Management System...');
  
  const orm = await MikroORM.init(config);
  const em = orm.em.fork();

  try {
    // Run migrations
    console.log('📦 Running database migrations...');
    const migrator = orm.getMigrator();
    await migrator.up();
    console.log('✅ Migrations completed successfully');

    // Get or create a sample organization for seeding
    let organization = await em.findOne('Organization', {});
    
    if (!organization) {
      console.log('🏢 Creating sample organization...');
      organization = em.create('Organization', {
        id: generateId(),
        name: 'Sample Organization',
        email: 'admin@sample.com',
        baseCurrency: 'USD',
        timezone: 'America/New_York',
        isActive: true,
        createdAt: new Date(),
        updatedAt: new Date()
      });
      await em.persistAndFlush(organization);
      console.log('✅ Sample organization created');
    }

    // Seed expense management data
    console.log('🌱 Seeding expense management data...');
    const seeder = new ExpenseManagementSeeder(em);
    await seeder.seed(organization.id);
    console.log('✅ Expense management data seeded successfully');

    // Verify setup
    console.log('🔍 Verifying setup...');
    const categoryCount = await em.count('ExpenseCategory', { organizationId: organization.id });
    const policyCount = await em.count('ExpensePolicy', { organizationId: organization.id });
    const workflowCount = await em.count('ApprovalWorkflow', { organizationId: organization.id });
    const mileageRateCount = await em.count('MileageRate', { organizationId: organization.id });

    console.log(`📊 Setup Summary:`);
    console.log(`   - Organization: ${organization.name} (${organization.id})`);
    console.log(`   - Expense Categories: ${categoryCount}`);
    console.log(`   - Expense Policies: ${policyCount}`);
    console.log(`   - Approval Workflows: ${workflowCount}`);
    console.log(`   - Mileage Rates: ${mileageRateCount}`);

    console.log('🎉 Expense Management System setup completed successfully!');
    console.log('');
    console.log('📋 Next Steps:');
    console.log('   1. Start creating expenses using the ExpenseTrackingService');
    console.log('   2. Upload receipts for OCR processing');
    console.log('   3. Configure additional approval workflows as needed');
    console.log('   4. Customize expense policies for your organization');
    console.log('');
    console.log('🔗 API Endpoints Available:');
    console.log('   - POST /api/organizations/{orgId}/expenses - Create expense');
    console.log('   - GET /api/organizations/{orgId}/expenses - List expenses');
    console.log('   - GET /api/organizations/{orgId}/expense-categories - List categories');
    console.log('   - POST /api/organizations/{orgId}/expenses/{expenseId}/submit - Submit for approval');

  } catch (error) {
    console.error('❌ Error setting up expense management system:', error);
    throw error;
  } finally {
    await orm.close();
  }
}

function generateId(): string {
  return Math.random().toString(36).substring(2) + Date.now().toString(36);
}

// Run the setup if this file is executed directly
if (require.main === module) {
  setupExpenseManagement()
    .then(() => {
      console.log('Setup completed successfully');
      process.exit(0);
    })
    .catch((error) => {
      console.error('Setup failed:', error);
      process.exit(1);
    });
}

export { setupExpenseManagement };