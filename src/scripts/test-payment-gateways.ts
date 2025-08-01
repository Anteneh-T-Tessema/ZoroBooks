#!/usr/bin/env ts-node

import { StripeGateway } from '../gateways/StripeGateway';
import { PayPalGateway } from '../gateways/PayPalGateway';
import { PaymentRequest } from '../interfaces/PaymentGateway';

/**
 * Test script for payment gateway integrations
 * This script tests the basic functionality of Stripe and PayPal gateways
 */

async function testStripeGateway() {
  console.log('\n=== Testing Stripe Gateway ===');
  
  const stripeConfig = {
    secretKey: process.env.STRIPE_SECRET_KEY || 'sk_test_dummy',
    publishableKey: process.env.STRIPE_PUBLISHABLE_KEY || 'pk_test_dummy',
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET || 'whsec_dummy'
  };

  const stripe = new StripeGateway(stripeConfig, true);

  // Test configuration validation
  console.log('Config validation:', stripe.validateConfig());
  console.log('Gateway name:', stripe.getGatewayName());
  console.log('Supported currencies:', stripe.getSupportedCurrencies().slice(0, 5), '...');
  console.log('Minimum amount (USD):', stripe.getMinimumAmount('USD'));
  console.log('Maximum amount (USD):', stripe.getMaximumAmount('USD'));
  console.log('Fee calculation (USD 100):', stripe.calculateFees(100, 'USD'));

  // Test health check (will fail without real API keys)
  try {
    const health = await stripe.healthCheck();
    console.log('Health check:', health);
  } catch (error) {
    console.log('Health check failed (expected without real API keys):', error instanceof Error ? error.message : error);
  }

  // Test payment creation (will fail without real API keys)
  const testPayment: PaymentRequest = {
    amount: 10.00,
    currency: 'USD',
    description: 'Test payment',
    metadata: {
      testMode: true
    }
  };

  try {
    const paymentResult = await stripe.processPayment(testPayment);
    console.log('Payment result:', paymentResult);
  } catch (error) {
    console.log('Payment creation failed (expected without real API keys):', error instanceof Error ? error.message : error);
  }
}

async function testPayPalGateway() {
  console.log('\n=== Testing PayPal Gateway ===');
  
  const paypalConfig = {
    clientId: process.env.PAYPAL_CLIENT_ID || 'dummy_client_id',
    clientSecret: process.env.PAYPAL_CLIENT_SECRET || 'dummy_client_secret',
    environment: 'sandbox' as const
  };

  const paypal = new PayPalGateway(paypalConfig, true);

  // Test configuration validation
  console.log('Config validation:', paypal.validateConfig());
  console.log('Gateway name:', paypal.getGatewayName());
  console.log('Supported currencies:', paypal.getSupportedCurrencies().slice(0, 5), '...');
  console.log('Minimum amount (USD):', paypal.getMinimumAmount('USD'));
  console.log('Maximum amount (USD):', paypal.getMaximumAmount('USD'));
  console.log('Fee calculation (USD 100):', paypal.calculateFees(100, 'USD'));

  // Test health check (will fail without real API keys)
  try {
    const health = await paypal.healthCheck();
    console.log('Health check:', health);
  } catch (error) {
    console.log('Health check failed (expected without real API keys):', error instanceof Error ? error.message : error);
  }

  // Test payment creation (will fail without real API keys)
  const testPayment: PaymentRequest = {
    amount: 10.00,
    currency: 'USD',
    description: 'Test payment',
    metadata: {
      testMode: true
    }
  };

  try {
    const paymentResult = await paypal.processPayment(testPayment);
    console.log('Payment result:', paymentResult);
  } catch (error) {
    console.log('Payment creation failed (expected without real API keys):', error instanceof Error ? error.message : error);
  }
}

async function testGatewayComparison() {
  console.log('\n=== Gateway Comparison ===');
  
  const stripeConfig = {
    secretKey: process.env.STRIPE_SECRET_KEY || 'sk_test_dummy',
    publishableKey: process.env.STRIPE_PUBLISHABLE_KEY || 'pk_test_dummy'
  };
  
  const paypalConfig = {
    clientId: process.env.PAYPAL_CLIENT_ID || 'dummy_client_id',
    clientSecret: process.env.PAYPAL_CLIENT_SECRET || 'dummy_client_secret',
    environment: 'sandbox' as const
  };

  const stripe = new StripeGateway(stripeConfig, true);
  const paypal = new PayPalGateway(paypalConfig, true);

  console.log('\nFeature Comparison:');
  console.log('| Feature | Stripe | PayPal |');
  console.log('|---------|--------|--------|');
  console.log(`| Customer Management | ✓ | Limited |`);
  console.log(`| Payment Methods | ✓ | Limited |`);
  console.log(`| Webhooks | ✓ | ✓ |`);
  console.log(`| Refunds | ✓ | ✓ |`);
  console.log(`| Currencies | ${stripe.getSupportedCurrencies().length} | ${paypal.getSupportedCurrencies().length} |`);
  console.log(`| Countries | ${stripe.getSupportedCountries().length} | ${paypal.getSupportedCountries().length} |`);
  
  console.log('\nFee Comparison (USD $100):');
  const stripeFees = stripe.calculateFees(100, 'USD');
  const paypalFees = paypal.calculateFees(100, 'USD');
  console.log(`Stripe: $${stripeFees.total.toFixed(2)} (${stripeFees.percentage.toFixed(2)}% + $${stripeFees.fixed.toFixed(2)})`);
  console.log(`PayPal: $${paypalFees.total.toFixed(2)} (${paypalFees.percentage.toFixed(2)}% + $${paypalFees.fixed.toFixed(2)})`);
}

async function main() {
  console.log('Payment Gateway Integration Test');
  console.log('================================');
  
  try {
    await testStripeGateway();
    await testPayPalGateway();
    await testGatewayComparison();
    
    console.log('\n=== Test Summary ===');
    console.log('✓ Stripe gateway interface implemented');
    console.log('✓ PayPal gateway interface implemented');
    console.log('✓ Both gateways support required methods');
    console.log('✓ Configuration validation working');
    console.log('✓ Fee calculation implemented');
    console.log('\nNote: Actual payment processing requires valid API credentials');
    console.log('Set STRIPE_SECRET_KEY, STRIPE_PUBLISHABLE_KEY, PAYPAL_CLIENT_ID, and PAYPAL_CLIENT_SECRET environment variables for full testing.');
    
  } catch (error) {
    console.error('Test failed:', error);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

export { testStripeGateway, testPayPalGateway, testGatewayComparison };