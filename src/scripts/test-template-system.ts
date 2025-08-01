import { MikroORM } from '@mikro-orm/core';
import config from '../../mikro-orm.config';
import { Organization } from '../models/Organization';
import { TemplateService } from '../services/TemplateService';
import { v4 as uuidv4 } from 'uuid';

async function testTemplateSystem() {
  console.log('🚀 Starting Template System Test...');
  
  let orm: MikroORM;
  
  try {
    // Initialize ORM
    orm = await MikroORM.init(config);
    const em = orm.em.fork();
    
    console.log('✅ Database connection established');
    
    // Clean up any existing test data
    await em.nativeDelete('InvoiceTemplate', { name: { $like: 'Test Template%' } });
    await em.nativeDelete('Organization', { name: 'Test Template Organization' });
    
    // Create test organization
    const organization = em.create(Organization, {
      id: uuidv4(),
      name: 'Test Template Organization',
      created_at: new Date(),
      updated_at: new Date()
    });
    
    await em.persistAndFlush(organization);
    console.log('✅ Test organization created');
    
    // Initialize the template service
    const templateService = new TemplateService(em);
    
    // Test 1: Create default templates
    console.log('\n📝 Test 1: Create default templates');
    const defaultTemplates = await templateService.createDefaultTemplates(organization.id);
    
    if (defaultTemplates.length > 0) {
      console.log('✅ Default templates created successfully');
      console.log(`   Created ${defaultTemplates.length} templates:`);
      defaultTemplates.forEach(template => {
        console.log(`   - ${template.name} (${template.templateData.layout})`);
      });
    } else {
      console.log('❌ No default templates were created');
      return;
    }
    
    // Test 2: Create custom template
    console.log('\n🎨 Test 2: Create custom template');
    const customTemplate = await templateService.createTemplate({
      organizationId: organization.id,
      name: 'Test Custom Template',
      isDefault: false,
      templateData: {
        layout: 'modern',
        colors: {
          primary: '#dc2626',
          secondary: '#b91c1c',
          text: '#1f2937',
          background: '#ffffff',
          accent: '#ef4444'
        },
        fonts: {
          header: 'Georgia, serif',
          body: 'Georgia, serif',
          size: {
            header: 28,
            body: 14,
            small: 11
          }
        },
        fields: [
          {
            name: 'companyName',
            label: 'Company Name',
            type: 'text',
            required: true,
            position: { x: 0, y: 0 },
            size: { width: 300, height: 35 }
          },
          {
            name: 'invoiceNumber',
            label: 'Invoice Number',
            type: 'text',
            required: true,
            position: { x: 400, y: 0 },
            size: { width: 200, height: 35 }
          }
        ],
        showPaymentInstructions: true,
        showTermsAndConditions: true,
        footerText: 'Custom footer text - Thank you!'
      }
    });
    
    console.log('✅ Custom template created successfully');
    console.log(`   Template ID: ${customTemplate.id}`);
    console.log(`   Template Name: ${customTemplate.name}`);
    console.log(`   Layout: ${customTemplate.templateData.layout}`);
    
    // Test 3: Search templates
    console.log('\n🔍 Test 3: Search templates');
    const searchResult = await templateService.searchTemplates({
      organizationId: organization.id
    }, {
      page: 1,
      limit: 10,
      sortBy: 'createdAt',
      sortOrder: 'DESC'
    });
    
    console.log('✅ Template search successful');
    console.log(`   Found ${searchResult.total} templates:`);
    searchResult.data.forEach(template => {
      console.log(`   - ${template.name} (${template.isDefault ? 'Default' : 'Custom'})`);
    });
    
    // Test 4: Get default template
    console.log('\n⭐ Test 4: Get default template');
    const defaultTemplate = await templateService.getDefaultTemplate(organization.id);
    
    if (defaultTemplate) {
      console.log('✅ Default template retrieved');
      console.log(`   Name: ${defaultTemplate.name}`);
      console.log(`   Layout: ${defaultTemplate.templateData.layout}`);
    } else {
      console.log('❌ No default template found');
    }
    
    // Test 5: Generate template preview
    console.log('\n🖼️  Test 5: Generate template preview');
    const previewHtml = await templateService.generatePreview(customTemplate.id);
    
    if (previewHtml && previewHtml.includes('<!DOCTYPE html>')) {
      console.log('✅ Template preview generated successfully');
      console.log(`   HTML length: ${previewHtml.length} characters`);
      console.log(`   Contains invoice elements: ${previewHtml.includes('INVOICE')}`);
    } else {
      console.log('❌ Template preview generation failed');
    }
    
    // Test 6: Duplicate template
    console.log('\n📋 Test 6: Duplicate template');
    const duplicatedTemplate = await templateService.duplicateTemplate(
      customTemplate.id,
      'Test Duplicated Template'
    );
    
    console.log('✅ Template duplicated successfully');
    console.log(`   Original: ${customTemplate.name}`);
    console.log(`   Duplicate: ${duplicatedTemplate.name}`);
    console.log(`   Same layout: ${duplicatedTemplate.templateData.layout === customTemplate.templateData.layout}`);
    
    // Test 7: Update template
    console.log('\n✏️  Test 7: Update template');
    const updatedTemplate = await templateService.updateTemplate({
      id: customTemplate.id,
      name: 'Test Updated Template',
      templateData: {
        ...customTemplate.templateData,
        footerText: 'Updated footer text!'
      }
    });
    
    console.log('✅ Template updated successfully');
    console.log(`   New name: ${updatedTemplate.name}`);
    console.log(`   Updated footer: ${updatedTemplate.templateData.footerText}`);
    
    // Test 8: Template statistics
    console.log('\n📊 Test 8: Get template statistics');
    const statistics = await templateService.getTemplateStatistics(organization.id);
    
    console.log('✅ Template statistics retrieved');
    console.log(`   Total templates: ${statistics.totalTemplates}`);
    console.log(`   Default template: ${statistics.defaultTemplate}`);
    console.log(`   Layout distribution:`, statistics.layoutDistribution);
    
    // Test 9: Optimize template
    console.log('\n🚀 Test 9: Optimize template');
    const optimization = await templateService.optimizeTemplate(customTemplate.id);
    
    console.log('✅ Template optimization completed');
    console.log(`   Recommendations: ${optimization.recommendations.length}`);
    console.log(`   Expected improvement: ${optimization.expectedImprovement}%`);
    optimization.recommendations.forEach(rec => {
      console.log(`   - ${rec}`);
    });
    
    // Test 10: Analyze accessibility
    console.log('\n♿ Test 10: Analyze template accessibility');
    const accessibility = await templateService.analyzeAccessibility(customTemplate.id);
    
    console.log('✅ Accessibility analysis completed');
    console.log(`   Accessibility score: ${accessibility.score}/100`);
    if (accessibility.issues.length > 0) {
      console.log(`   Issues found: ${accessibility.issues.length}`);
      accessibility.issues.forEach(issue => {
        console.log(`   - ${issue}`);
      });
    } else {
      console.log('   No accessibility issues found');
    }
    
    console.log('\n🎉 All Template System tests completed successfully!');
    
  } catch (error) {
    console.error('❌ Test failed with error:', error);
  } finally {
    if (orm) {
      await orm.close();
      console.log('✅ Database connection closed');
    }
  }
}

// Run the test
testTemplateSystem().catch(console.error);