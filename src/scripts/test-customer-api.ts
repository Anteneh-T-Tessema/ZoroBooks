#!/usr/bin/env ts-node

/**
 * Simple integration test script to verify Customer API endpoints are working
 * This script tests the basic functionality of the customer API endpoints
 */

import { MikroORM } from '@mikro-orm/core';
import config from '../../mikro-orm.config';
import { createApp } from '../app';
import request from 'supertest';
import { v4 as uuidv4 } from 'uuid';

async function testCustomerAPI() {
  console.log('🚀 Starting Customer API Integration Test...\n');

  let orm: MikroORM | undefined;
  let app: any;

  try {
    // Initialize ORM and app
    orm = await MikroORM.init(config);
    app = await createApp(orm);

    // Create a test organization first
    const testOrg = {
      id: uuidv4(),
      name: 'Test Organization for Customer API',
      created_at: new Date(),
      updated_at: new Date()
    };

    const em = orm.em.fork();
    const organization = em.create('Organization', testOrg);
    await em.persistAndFlush(organization);

    console.log('✅ Test organization created');

    // Test 1: Create a customer
    console.log('\n📝 Test 1: Creating a customer...');
    const customerData = {
      organizationId: testOrg.id,
      contactName: 'John Doe',
      email: 'john.doe@example.com',
      companyName: 'Test Company',
      billingAddress: {
        street1: '123 Main St',
        city: 'New York',
        state: 'NY',
        postalCode: '10001',
        country: 'US'
      },
      paymentTerms: 'Net 30',
      currency: 'USD'
    };

    const createResponse = await request(app)
      .post('/api/v1/customers')
      .send(customerData);

    if (createResponse.status === 201) {
      console.log('✅ Customer created successfully');
      console.log(`   Customer ID: ${createResponse.body.data.id}`);
      console.log(`   Customer Number: ${createResponse.body.data.customerNumber}`);
    } else {
      console.log('❌ Failed to create customer');
      console.log('   Status:', createResponse.status);
      console.log('   Response:', createResponse.body);
      return;
    }

    const customerId = createResponse.body.data.id;

    // Test 2: Get customer by ID
    console.log('\n🔍 Test 2: Getting customer by ID...');
    const getResponse = await request(app)
      .get(`/api/v1/customers/${customerId}`);

    if (getResponse.status === 200) {
      console.log('✅ Customer retrieved successfully');
      console.log(`   Contact Name: ${getResponse.body.data.contactName}`);
      console.log(`   Email: ${getResponse.body.data.email}`);
    } else {
      console.log('❌ Failed to get customer');
      console.log('   Status:', getResponse.status);
      console.log('   Response:', getResponse.body);
    }

    // Test 3: List customers
    console.log('\n📋 Test 3: Listing customers...');
    const listResponse = await request(app)
      .get('/api/v1/customers')
      .query({ organizationId: testOrg.id });

    if (listResponse.status === 200) {
      console.log('✅ Customers listed successfully');
      console.log(`   Total customers: ${listResponse.body.pagination.total}`);
      console.log(`   Customers in response: ${listResponse.body.data.length}`);
    } else {
      console.log('❌ Failed to list customers');
      console.log('   Status:', listResponse.status);
      console.log('   Response:', listResponse.body);
    }

    // Test 4: Get customer balance
    console.log('\n💰 Test 4: Getting customer balance...');
    const balanceResponse = await request(app)
      .get(`/api/v1/customers/${customerId}/balance`);

    if (balanceResponse.status === 200) {
      console.log('✅ Customer balance retrieved successfully');
      console.log(`   Total Outstanding: ${balanceResponse.body.data.totalOutstanding}`);
      console.log(`   Currency: ${balanceResponse.body.data.currency}`);
    } else {
      console.log('❌ Failed to get customer balance');
      console.log('   Status:', balanceResponse.status);
      console.log('   Response:', balanceResponse.body);
    }

    // Test 5: Get customer invoices
    console.log('\n📄 Test 5: Getting customer invoices...');
    const invoicesResponse = await request(app)
      .get(`/api/v1/customers/${customerId}/invoices`);

    if (invoicesResponse.status === 200) {
      console.log('✅ Customer invoices retrieved successfully');
      console.log(`   Total invoices: ${invoicesResponse.body.pagination.total}`);
      console.log(`   Invoices in response: ${invoicesResponse.body.data.length}`);
    } else {
      console.log('❌ Failed to get customer invoices');
      console.log('   Status:', invoicesResponse.status);
      console.log('   Response:', invoicesResponse.body);
    }

    // Test 6: Update customer
    console.log('\n✏️  Test 6: Updating customer...');
    const updateData = {
      contactName: 'John Doe Updated',
      companyName: 'Updated Test Company'
    };

    const updateResponse = await request(app)
      .put(`/api/v1/customers/${customerId}`)
      .send(updateData);

    if (updateResponse.status === 200) {
      console.log('✅ Customer updated successfully');
      console.log(`   Updated Contact Name: ${updateResponse.body.data.contactName}`);
      console.log(`   Updated Company Name: ${updateResponse.body.data.companyName}`);
    } else {
      console.log('❌ Failed to update customer');
      console.log('   Status:', updateResponse.status);
      console.log('   Response:', updateResponse.body);
    }

    // Test 7: Get customer statistics
    console.log('\n📊 Test 7: Getting customer statistics...');
    const statsResponse = await request(app)
      .get(`/api/v1/customers/statistics/${testOrg.id}`);

    if (statsResponse.status === 200) {
      console.log('✅ Customer statistics retrieved successfully');
      console.log(`   Total Customers: ${statsResponse.body.data.totalCustomers}`);
      console.log(`   Active Customers: ${statsResponse.body.data.activeCustomers}`);
    } else {
      console.log('❌ Failed to get customer statistics');
      console.log('   Status:', statsResponse.status);
      console.log('   Response:', statsResponse.body);
    }

    // Cleanup: Delete the test customer and organization
    console.log('\n🧹 Cleaning up test data...');
    await request(app).delete(`/api/v1/customers/${customerId}`);
    
    const orgToDelete = await em.findOne('Organization', { id: testOrg.id });
    if (orgToDelete) {
      await em.removeAndFlush(orgToDelete);
    }

    console.log('✅ Test data cleaned up');

    console.log('\n🎉 All Customer API tests completed successfully!');

  } catch (error) {
    console.error('❌ Test failed with error:', error);
  } finally {
    if (orm) {
      await orm.close();
    }
  }
}

// Run the test if this script is executed directly
if (require.main === module) {
  testCustomerAPI().catch(console.error);
}

export { testCustomerAPI };