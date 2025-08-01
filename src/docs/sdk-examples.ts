/**
 * Aria Finance Invoicing & Billing System SDK Examples
 * 
 * This file contains comprehensive code examples for integrating with the
 * Aria Finance Invoicing & Billing System API using various programming languages.
 */

export const sdkExamples = {
  // JavaScript/TypeScript SDK Examples
  javascript: {
    installation: `
# Install the Aria Finance SDK
npm install @aria-finance/invoicing-sdk

# Or using yarn
yarn add @aria-finance/invoicing-sdk
    `,
    
    initialization: `
import { AriaFinanceClient } from '@aria-finance/invoicing-sdk';

// Initialize the client
const client = new AriaFinanceClient({
  apiKey: 'your-api-key',
  baseUrl: 'https://api.ariafinance.com/v1',
  timeout: 30000
});

// Or for development
const devClient = new AriaFinanceClient({
  apiKey: 'dev-api-key',
  baseUrl: 'http://localhost:3000/api/v1'
});
    `,
    
    customerManagement: `
// Create a new customer
const customer = await client.customers.create({
  companyName: 'Acme Corporation',
  contactName: 'John Doe',
  email: 'john.doe@acme.com',
  phone: '+1-555-123-4567',
  billingAddress: {
    street1: '123 Main Street',
    city: 'New York',
    state: 'NY',
    postalCode: '10001',
    country: 'US'
  },
  paymentTerms: 'Net 30',
  creditLimit: 10000.00,
  currency: 'USD'
});

console.log('Customer created:', customer.id);

// Get customer by ID
const existingCustomer = await client.customers.get(customer.id);

// Update customer
const updatedCustomer = await client.customers.update(customer.id, {
  creditLimit: 15000.00,
  phone: '+1-555-123-4568'
});

// List customers with pagination
const customers = await client.customers.list({
  page: 1,
  limit: 20,
  search: 'Acme'
});

// Delete customer
await client.customers.delete(customer.id);
    `,
    
    invoiceManagement: `
// Create an invoice
const invoice = await client.invoices.create({
  customerId: 'customer-uuid',
  issueDate: '2024-07-30',
  dueDate: '2024-08-29',
  paymentTerms: 'Net 30',
  currency: 'USD',
  notes: 'Thank you for your business!',
  lineItems: [
    {
      description: 'Professional Services',
      quantity: 10,
      unitPrice: 100.00,
      taxRate: 0.08
    },
    {
      description: 'Software License',
      quantity: 1,
      unitPrice: 500.00,
      taxRate: 0.08
    }
  ]
});

console.log('Invoice created:', invoice.invoiceNumber);

// Send invoice to customer
await client.invoices.send(invoice.id);

// Generate PDF
const pdfBuffer = await client.invoices.generatePdf(invoice.id);

// Update invoice
const updatedInvoice = await client.invoices.update(invoice.id, {
  notes: 'Updated: Thank you for your business!',
  dueDate: '2024-09-15'
});

// List invoices with filters
const invoices = await client.invoices.list({
  customerId: 'customer-uuid',
  status: ['SENT', 'VIEWED'],
  startDate: '2024-01-01',
  endDate: '2024-12-31',
  page: 1,
  limit: 50
});

// Mark invoice as paid (manual)
await client.invoices.markAsPaid(invoice.id, {
  paymentAmount: invoice.total,
  paymentDate: '2024-08-01',
  paymentMethod: 'Check',
  reference: 'Check #1234'
});
    `,
    
    paymentProcessing: `
// Process a payment
const payment = await client.payments.process({
  invoiceId: 'invoice-uuid',
  amount: 1080.00,
  currency: 'USD',
  paymentMethod: {
    type: 'CREDIT_CARD',
    token: 'tok_1234567890', // From Stripe, PayPal, etc.
    saveMethod: false
  },
  description: 'Payment for Invoice INV-2024-001'
});

console.log('Payment processed:', payment.id);

// Refund a payment
const refund = await client.payments.refund(payment.id, {
  amount: 540.00, // Partial refund
  reason: 'Customer request'
});

// Get payment details
const paymentDetails = await client.payments.get(payment.id);

// List payments for a customer
const customerPayments = await client.payments.list({
  customerId: 'customer-uuid',
  status: 'COMPLETED',
  startDate: '2024-01-01'
});

// Save payment method for future use
const savedMethod = await client.payments.savePaymentMethod('customer-uuid', {
  type: 'CREDIT_CARD',
  token: 'tok_1234567890'
});

// Process payment with saved method
const recurringPayment = await client.payments.process({
  invoiceId: 'invoice-uuid',
  amount: 1080.00,
  paymentMethodId: savedMethod.id
});
    `,
    
    analytics: `
// Get dashboard analytics
const dashboard = await client.analytics.getDashboard({
  startDate: '2024-01-01',
  endDate: '2024-12-31',
  currency: 'USD'
});

console.log('Total revenue:', dashboard.salesMetrics.totalRevenue);
console.log('Payment rate:', dashboard.salesMetrics.paymentRate);

// Get invoice status summary
const statusSummary = await client.analytics.getInvoiceStatusSummary({
  startDate: '2024-07-01',
  endDate: '2024-07-31'
});

// Get customer payment behavior
const customerBehavior = await client.analytics.getCustomerPaymentBehavior({
  limit: 10
});

// Get cash flow forecast
const cashFlow = await client.analytics.getCashFlowForecast({
  days: 90
});

// Get real-time metrics
const realtimeMetrics = await client.analytics.getRealtimeMetrics();
    `,
    
    reports: `
// Generate aged receivables report
const agedReceivables = await client.reports.getAgedReceivables({
  startDate: '2024-01-01',
  endDate: '2024-12-31'
});

// Generate sales analysis report
const salesAnalysis = await client.reports.getSalesAnalysis({
  startDate: '2024-01-01',
  endDate: '2024-12-31',
  groupBy: 'month'
});

// Generate collection efficiency report
const collectionEfficiency = await client.reports.getCollectionEfficiency({
  startDate: '2024-01-01',
  endDate: '2024-12-31'
});

// Export report to CSV
const csvBuffer = await client.reports.export({
  reportType: 'aged-receivables',
  format: 'CSV',
  filters: {
    startDate: '2024-01-01',
    endDate: '2024-12-31'
  }
});

// Save CSV to file
import fs from 'fs';
fs.writeFileSync('aged-receivables.csv', csvBuffer);
    `,
    
    errorHandling: `
import { AriaFinanceError, ValidationError, PaymentError } from '@aria-finance/invoicing-sdk';

try {
  const invoice = await client.invoices.create(invalidData);
} catch (error) {
  if (error instanceof ValidationError) {
    console.error('Validation error:', error.details);
    // Handle validation errors
  } else if (error instanceof PaymentError) {
    console.error('Payment error:', error.code, error.message);
    // Handle payment processing errors
  } else if (error instanceof AriaFinanceError) {
    console.error('API error:', error.statusCode, error.message);
    // Handle general API errors
  } else {
    console.error('Unexpected error:', error);
    // Handle unexpected errors
  }
}
    `,
    
    webhooks: `
import express from 'express';
import { AriaFinanceWebhooks } from '@aria-finance/invoicing-sdk';

const app = express();
const webhooks = new AriaFinanceWebhooks({
  secret: 'your-webhook-secret'
});

// Handle payment completed webhook
app.post('/webhooks/aria-finance', express.raw({ type: 'application/json' }), (req, res) => {
  try {
    const event = webhooks.verifyAndParse(req.body, req.headers['aria-signature']);
    
    switch (event.type) {
      case 'payment.completed':
        console.log('Payment completed:', event.data.payment);
        // Update your database, send notifications, etc.
        break;
        
      case 'payment.failed':
        console.log('Payment failed:', event.data.payment);
        // Handle failed payment
        break;
        
      case 'invoice.viewed':
        console.log('Invoice viewed:', event.data.invoice);
        // Track invoice engagement
        break;
        
      case 'invoice.overdue':
        console.log('Invoice overdue:', event.data.invoice);
        // Send overdue notifications
        break;
        
      default:
        console.log('Unhandled event type:', event.type);
    }
    
    res.status(200).send('OK');
  } catch (error) {
    console.error('Webhook error:', error);
    res.status(400).send('Invalid webhook');
  }
});
    `
  },

  // Python SDK Examples
  python: {
    installation: `
# Install the Aria Finance Python SDK
pip install aria-finance-sdk

# Or using poetry
poetry add aria-finance-sdk
    `,
    
    initialization: `
from aria_finance import AriaFinanceClient

# Initialize the client
client = AriaFinanceClient(
    api_key='your-api-key',
    base_url='https://api.ariafinance.com/v1',
    timeout=30
)

# Or for development
dev_client = AriaFinanceClient(
    api_key='dev-api-key',
    base_url='http://localhost:3000/api/v1'
)
    `,
    
    customerManagement: `
# Create a new customer
customer = client.customers.create({
    'company_name': 'Acme Corporation',
    'contact_name': 'John Doe',
    'email': 'john.doe@acme.com',
    'phone': '+1-555-123-4567',
    'billing_address': {
        'street1': '123 Main Street',
        'city': 'New York',
        'state': 'NY',
        'postal_code': '10001',
        'country': 'US'
    },
    'payment_terms': 'Net 30',
    'credit_limit': 10000.00,
    'currency': 'USD'
})

print(f"Customer created: {customer['id']}")

# Get customer by ID
existing_customer = client.customers.get(customer['id'])

# Update customer
updated_customer = client.customers.update(customer['id'], {
    'credit_limit': 15000.00,
    'phone': '+1-555-123-4568'
})

# List customers with pagination
customers = client.customers.list(
    page=1,
    limit=20,
    search='Acme'
)

# Delete customer
client.customers.delete(customer['id'])
    `,
    
    invoiceManagement: `
# Create an invoice
invoice = client.invoices.create({
    'customer_id': 'customer-uuid',
    'issue_date': '2024-07-30',
    'due_date': '2024-08-29',
    'payment_terms': 'Net 30',
    'currency': 'USD',
    'notes': 'Thank you for your business!',
    'line_items': [
        {
            'description': 'Professional Services',
            'quantity': 10,
            'unit_price': 100.00,
            'tax_rate': 0.08
        },
        {
            'description': 'Software License',
            'quantity': 1,
            'unit_price': 500.00,
            'tax_rate': 0.08
        }
    ]
})

print(f"Invoice created: {invoice['invoice_number']}")

# Send invoice to customer
client.invoices.send(invoice['id'])

# Generate PDF
pdf_data = client.invoices.generate_pdf(invoice['id'])

# Save PDF to file
with open(f"invoice_{invoice['invoice_number']}.pdf", 'wb') as f:
    f.write(pdf_data)

# List invoices with filters
invoices = client.invoices.list(
    customer_id='customer-uuid',
    status=['SENT', 'VIEWED'],
    start_date='2024-01-01',
    end_date='2024-12-31',
    page=1,
    limit=50
)
    `,
    
    errorHandling: `
from aria_finance import AriaFinanceError, ValidationError, PaymentError

try:
    invoice = client.invoices.create(invalid_data)
except ValidationError as e:
    print(f"Validation error: {e.details}")
    # Handle validation errors
except PaymentError as e:
    print(f"Payment error: {e.code} - {e.message}")
    # Handle payment processing errors
except AriaFinanceError as e:
    print(f"API error: {e.status_code} - {e.message}")
    # Handle general API errors
except Exception as e:
    print(f"Unexpected error: {e}")
    # Handle unexpected errors
    `
  },

  // PHP SDK Examples
  php: {
    installation: `
// Install via Composer
composer require aria-finance/invoicing-sdk
    `,
    
    initialization: `
<?php
require_once 'vendor/autoload.php';

use AriaFinance\\InvoicingSDK\\Client;

// Initialize the client
$client = new Client([
    'api_key' => 'your-api-key',
    'base_url' => 'https://api.ariafinance.com/v1',
    'timeout' => 30
]);

// Or for development
$devClient = new Client([
    'api_key' => 'dev-api-key',
    'base_url' => 'http://localhost:3000/api/v1'
]);
?>
    `,
    
    customerManagement: `
<?php
// Create a new customer
$customer = $client->customers->create([
    'company_name' => 'Acme Corporation',
    'contact_name' => 'John Doe',
    'email' => 'john.doe@acme.com',
    'phone' => '+1-555-123-4567',
    'billing_address' => [
        'street1' => '123 Main Street',
        'city' => 'New York',
        'state' => 'NY',
        'postal_code' => '10001',
        'country' => 'US'
    ],
    'payment_terms' => 'Net 30',
    'credit_limit' => 10000.00,
    'currency' => 'USD'
]);

echo "Customer created: " . $customer['id'] . "\\n";

// Get customer by ID
$existingCustomer = $client->customers->get($customer['id']);

// Update customer
$updatedCustomer = $client->customers->update($customer['id'], [
    'credit_limit' => 15000.00,
    'phone' => '+1-555-123-4568'
]);

// List customers with pagination
$customers = $client->customers->list([
    'page' => 1,
    'limit' => 20,
    'search' => 'Acme'
]);

// Delete customer
$client->customers->delete($customer['id']);
?>
    `
  },

  // cURL Examples
  curl: {
    authentication: `
# All API requests require authentication
# Replace YOUR_API_TOKEN with your actual API token

export API_TOKEN="your-api-token"
export BASE_URL="https://api.ariafinance.com/v1"
    `,
    
    customerManagement: `
# Create a customer
curl -X POST "$BASE_URL/customers" \\
  -H "Authorization: Bearer $API_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{
    "company_name": "Acme Corporation",
    "contact_name": "John Doe",
    "email": "john.doe@acme.com",
    "phone": "+1-555-123-4567",
    "billing_address": {
      "street1": "123 Main Street",
      "city": "New York",
      "state": "NY",
      "postal_code": "10001",
      "country": "US"
    },
    "payment_terms": "Net 30",
    "credit_limit": 10000.00,
    "currency": "USD"
  }'

# Get customer by ID
curl -X GET "$BASE_URL/customers/customer-uuid" \\
  -H "Authorization: Bearer $API_TOKEN"

# List customers
curl -X GET "$BASE_URL/customers?page=1&limit=20" \\
  -H "Authorization: Bearer $API_TOKEN"

# Update customer
curl -X PUT "$BASE_URL/customers/customer-uuid" \\
  -H "Authorization: Bearer $API_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{
    "credit_limit": 15000.00,
    "phone": "+1-555-123-4568"
  }'

# Delete customer
curl -X DELETE "$BASE_URL/customers/customer-uuid" \\
  -H "Authorization: Bearer $API_TOKEN"
    `,
    
    invoiceManagement: `
# Create an invoice
curl -X POST "$BASE_URL/invoices" \\
  -H "Authorization: Bearer $API_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{
    "customer_id": "customer-uuid",
    "issue_date": "2024-07-30",
    "due_date": "2024-08-29",
    "payment_terms": "Net 30",
    "currency": "USD",
    "notes": "Thank you for your business!",
    "line_items": [
      {
        "description": "Professional Services",
        "quantity": 10,
        "unit_price": 100.00,
        "tax_rate": 0.08
      }
    ]
  }'

# Send invoice
curl -X POST "$BASE_URL/invoices/invoice-uuid/send" \\
  -H "Authorization: Bearer $API_TOKEN"

# Generate PDF
curl -X GET "$BASE_URL/invoices/invoice-uuid/pdf" \\
  -H "Authorization: Bearer $API_TOKEN" \\
  -o "invoice.pdf"

# List invoices
curl -X GET "$BASE_URL/invoices?status=SENT,VIEWED&page=1&limit=50" \\
  -H "Authorization: Bearer $API_TOKEN"
    `,
    
    paymentProcessing: `
# Process a payment
curl -X POST "$BASE_URL/payments" \\
  -H "Authorization: Bearer $API_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{
    "invoice_id": "invoice-uuid",
    "amount": 1080.00,
    "currency": "USD",
    "payment_method": {
      "type": "CREDIT_CARD",
      "token": "tok_1234567890"
    },
    "description": "Payment for Invoice INV-2024-001"
  }'

# Get payment details
curl -X GET "$BASE_URL/payments/payment-uuid" \\
  -H "Authorization: Bearer $API_TOKEN"

# Refund payment
curl -X POST "$BASE_URL/payments/payment-uuid/refund" \\
  -H "Authorization: Bearer $API_TOKEN" \\
  -H "Content-Type: application/json" \\
  -d '{
    "amount": 540.00,
    "reason": "Customer request"
  }'
    `
  }
};

export const postmanCollection = {
  info: {
    name: 'Aria Finance Invoicing & Billing API',
    description: 'Complete API collection for the Aria Finance Invoicing & Billing System',
    version: '1.0.0',
    schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json'
  },
  auth: {
    type: 'bearer',
    bearer: [
      {
        key: 'token',
        value: '{{api_token}}',
        type: 'string'
      }
    ]
  },
  variable: [
    {
      key: 'base_url',
      value: 'https://api.ariafinance.com/v1',
      type: 'string'
    },
    {
      key: 'api_token',
      value: 'your-api-token',
      type: 'string'
    }
  ],
  item: [
    {
      name: 'Authentication',
      item: [
        {
          name: 'Login',
          request: {
            method: 'POST',
            header: [
              {
                key: 'Content-Type',
                value: 'application/json'
              }
            ],
            body: {
              mode: 'raw',
              raw: JSON.stringify({
                email: 'user@example.com',
                password: 'password123'
              })
            },
            url: {
              raw: '{{base_url}}/auth/login',
              host: ['{{base_url}}'],
              path: ['auth', 'login']
            }
          }
        }
      ]
    },
    {
      name: 'Customers',
      item: [
        {
          name: 'Create Customer',
          request: {
            method: 'POST',
            header: [
              {
                key: 'Content-Type',
                value: 'application/json'
              }
            ],
            body: {
              mode: 'raw',
              raw: JSON.stringify({
                company_name: 'Acme Corporation',
                contact_name: 'John Doe',
                email: 'john.doe@acme.com',
                billing_address: {
                  street1: '123 Main Street',
                  city: 'New York',
                  state: 'NY',
                  postal_code: '10001',
                  country: 'US'
                }
              })
            },
            url: {
              raw: '{{base_url}}/customers',
              host: ['{{base_url}}'],
              path: ['customers']
            }
          }
        },
        {
          name: 'Get Customer',
          request: {
            method: 'GET',
            url: {
              raw: '{{base_url}}/customers/{{customer_id}}',
              host: ['{{base_url}}'],
              path: ['customers', '{{customer_id}}']
            }
          }
        },
        {
          name: 'List Customers',
          request: {
            method: 'GET',
            url: {
              raw: '{{base_url}}/customers?page=1&limit=20',
              host: ['{{base_url}}'],
              path: ['customers'],
              query: [
                {
                  key: 'page',
                  value: '1'
                },
                {
                  key: 'limit',
                  value: '20'
                }
              ]
            }
          }
        }
      ]
    }
    // Additional collections would be added here...
  ]
};