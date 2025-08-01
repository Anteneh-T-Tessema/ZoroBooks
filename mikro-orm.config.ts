import { defineConfig } from '@mikro-orm/postgresql';
import { User } from './src/models/User';
import { Organization } from './src/models/Organization';
import { ChartOfAccount } from './src/models/ChartOfAccount';
import { BankTransaction } from './src/models/BankTransaction';
import { GeneralLedgerEntry } from './src/models/GeneralLedgerEntry';
import { GeneralLedgerLine } from './src/models/GeneralLedgerLine';
import { BankConnection } from './src/models/BankConnection';
import { AITransactionSuggestion } from './src/models/AITransactionSuggestion';
import { Customer } from './src/models/Customer';
import { CustomerPortalAccess } from './src/models/CustomerPortalAccess';
import { CustomerPortalSession } from './src/models/CustomerPortalSession';
import { Invoice } from './src/models/Invoice';
import { InvoiceLineItem } from './src/models/InvoiceLineItem';
import { InvoiceTemplate } from './src/models/InvoiceTemplate';
import { Payment } from './src/models/Payment';

export default defineConfig({
  entities: [
    User, 
    Organization, 
    ChartOfAccount, 
    BankTransaction, 
    GeneralLedgerEntry, 
    GeneralLedgerLine,
    BankConnection,
    AITransactionSuggestion,
    Customer,
    CustomerPortalAccess,
    CustomerPortalSession,
    Invoice,
    InvoiceLineItem,
    InvoiceTemplate,
    Payment
  ],
  dbName: 'aria_finance',
  user: 'postgres',
  password: '',
  host: 'localhost',
  port: 5432,
  migrations: {
    path: './migrations',
  },
  debug: true,
});
