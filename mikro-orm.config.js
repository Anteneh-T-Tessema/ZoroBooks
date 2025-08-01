"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const postgresql_1 = require("@mikro-orm/postgresql");
const User_1 = require("./src/models/User");
const Organization_1 = require("./src/models/Organization");
const ChartOfAccount_1 = require("./src/models/ChartOfAccount");
const BankTransaction_1 = require("./src/models/BankTransaction");
const GeneralLedgerEntry_1 = require("./src/models/GeneralLedgerEntry");
const GeneralLedgerLine_1 = require("./src/models/GeneralLedgerLine");
const BankConnection_1 = require("./src/models/BankConnection");
const AITransactionSuggestion_1 = require("./src/models/AITransactionSuggestion");
const Customer_1 = require("./src/models/Customer");
const CustomerPortalAccess_1 = require("./src/models/CustomerPortalAccess");
const CustomerPortalSession_1 = require("./src/models/CustomerPortalSession");
const Invoice_1 = require("./src/models/Invoice");
const InvoiceLineItem_1 = require("./src/models/InvoiceLineItem");
const InvoiceTemplate_1 = require("./src/models/InvoiceTemplate");
const Payment_1 = require("./src/models/Payment");
exports.default = (0, postgresql_1.defineConfig)({
    entities: [
        User_1.User,
        Organization_1.Organization,
        ChartOfAccount_1.ChartOfAccount,
        BankTransaction_1.BankTransaction,
        GeneralLedgerEntry_1.GeneralLedgerEntry,
        GeneralLedgerLine_1.GeneralLedgerLine,
        BankConnection_1.BankConnection,
        AITransactionSuggestion_1.AITransactionSuggestion,
        Customer_1.Customer,
        CustomerPortalAccess_1.CustomerPortalAccess,
        CustomerPortalSession_1.CustomerPortalSession,
        Invoice_1.Invoice,
        InvoiceLineItem_1.InvoiceLineItem,
        InvoiceTemplate_1.InvoiceTemplate,
        Payment_1.Payment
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
