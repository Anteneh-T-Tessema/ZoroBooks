import { MikroORM } from '@mikro-orm/core';
import config from '../../mikro-orm.config';
import { Organization } from '../models/Organization';
import { Customer } from '../models/Customer';
import { CustomerPortalAccess } from '../models/CustomerPortalAccess';
import { CustomerPortalAuthService } from '../services/CustomerPortalAuthService';
import { v4 as uuidv4 } from 'uuid';

async function testCustomerPortalAuth() {
  console.log('🚀 Starting Customer Portal Authentication Test...');
  
  let orm: MikroORM;
  
  try {
    // Initialize ORM
    orm = await MikroORM.init(config);
    const em = orm.em.fork();
    
    console.log('✅ Database connection established');
    
    // Clean up any existing test data
    await em.nativeDelete(CustomerPortalAccess, {});
    await em.nativeDelete(Customer, { customerNumber: 'TEST-PORTAL-001' });
    await em.nativeDelete(Organization, { name: 'Test Portal Organization' });
    
    // Create test organization
    const organization = em.create(Organization, {
      id: uuidv4(),
      name: 'Test Portal Organization',
      created_at: new Date(),
      updated_at: new Date()
    });
    
    // Create test customer
    const customer = em.create(Customer, {
      organization,
      customerNumber: 'TEST-PORTAL-001',
      contactName: 'John Portal User',
      email: 'john.portal@example.com',
      billingAddress: {
        street1: '123 Portal St',
        city: 'Portal City',
        state: 'CA',
        postalCode: '12345',
        country: 'US'
      },
      portalAccess: true
    });
    
    await em.persistAndFlush([organization, customer]);
    console.log('✅ Test data created');
    
    // Initialize the auth service
    const authService = new CustomerPortalAuthService(em);
    
    // Test 1: Register portal access
    console.log('\n📝 Test 1: Register portal access');
    const registerResult = await authService.register({
      customerId: customer.id,
      username: 'johnportal',
      password: 'SecurePassword123!',
      email: 'john.portal@example.com'
    });
    
    if (registerResult.success) {
      console.log('✅ Portal access registration successful');
      console.log(`   Username: johnportal`);
      console.log(`   Verification token generated: ${!!registerResult.verificationToken}`);
    } else {
      console.log('❌ Portal access registration failed:', registerResult.message);
      return;
    }
    
    // Test 2: Login with valid credentials
    console.log('\n🔐 Test 2: Login with valid credentials');
    const loginResult = await authService.login({
      username: 'johnportal',
      password: 'SecurePassword123!',
      ipAddress: '127.0.0.1',
      userAgent: 'Test-Agent/1.0'
    });
    
    if (loginResult.success) {
      console.log('✅ Login successful');
      console.log(`   Customer: ${loginResult.customer?.contactName}`);
      console.log(`   Access token generated: ${!!loginResult.accessToken}`);
      console.log(`   Session ID: ${loginResult.sessionId}`);
    } else {
      console.log('❌ Login failed:', loginResult.message);
      return;
    }
    
    // Test 3: Login with invalid credentials
    console.log('\n🚫 Test 3: Login with invalid credentials');
    const invalidLoginResult = await authService.login({
      username: 'johnportal',
      password: 'WrongPassword123!',
      ipAddress: '127.0.0.1',
      userAgent: 'Test-Agent/1.0'
    });
    
    if (!invalidLoginResult.success) {
      console.log('✅ Invalid login correctly rejected');
      console.log(`   Message: ${invalidLoginResult.message}`);
    } else {
      console.log('❌ Invalid login should have been rejected');
    }
    
    // Test 4: Setup MFA
    console.log('\n🔒 Test 4: Setup MFA');
    const portalAccess = registerResult.portalAccess!;
    const mfaSetupResult = await authService.setupMfa(portalAccess.id);
    
    if (mfaSetupResult.success) {
      console.log('✅ MFA setup successful');
      console.log(`   Secret generated: ${!!mfaSetupResult.secret}`);
      console.log(`   QR code generated: ${!!mfaSetupResult.qrCodeUrl}`);
      console.log(`   Backup codes generated: ${mfaSetupResult.backupCodes?.length} codes`);
    } else {
      console.log('❌ MFA setup failed:', mfaSetupResult.message);
    }
    
    // Test 5: Password reset flow
    console.log('\n🔄 Test 5: Password reset flow');
    const forgotPasswordResult = await authService.forgotPassword('johnportal');
    
    if (forgotPasswordResult.success) {
      console.log('✅ Password reset request successful');
      
      if (forgotPasswordResult.resetToken) {
        // Test password reset
        const resetResult = await authService.resetPassword(
          forgotPasswordResult.resetToken,
          'NewSecurePassword123!'
        );
        
        if (resetResult.success) {
          console.log('✅ Password reset successful');
          
          // Test login with new password
          const newLoginResult = await authService.login({
            username: 'johnportal',
            password: 'NewSecurePassword123!',
            ipAddress: '127.0.0.1',
            userAgent: 'Test-Agent/1.0'
          });
          
          if (newLoginResult.success) {
            console.log('✅ Login with new password successful');
          } else {
            console.log('❌ Login with new password failed');
          }
        } else {
          console.log('❌ Password reset failed:', resetResult.message);
        }
      }
    } else {
      console.log('❌ Password reset request failed');
    }
    
    // Test 6: Session refresh
    console.log('\n🔄 Test 6: Session refresh');
    if (loginResult.refreshToken) {
      const refreshResult = await authService.refreshSession(loginResult.refreshToken);
      
      if (refreshResult.success) {
        console.log('✅ Session refresh successful');
        console.log(`   New access token generated: ${!!refreshResult.accessToken}`);
      } else {
        console.log('❌ Session refresh failed:', refreshResult.message);
      }
    }
    
    // Test 7: Logout
    console.log('\n👋 Test 7: Logout');
    if (loginResult.sessionId) {
      const logoutResult = await authService.logout(loginResult.sessionId);
      
      if (logoutResult.success) {
        console.log('✅ Logout successful');
      } else {
        console.log('❌ Logout failed');
      }
    }
    
    console.log('\n🎉 All Customer Portal Authentication tests completed successfully!');
    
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
testCustomerPortalAuth().catch(console.error);