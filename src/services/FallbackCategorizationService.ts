import { BankTransaction } from '../models/BankTransaction';
import { ChartOfAccount } from '../models/ChartOfAccount';
import { BusinessLogicError, ErrorCode } from '../errors/CustomErrors';

export interface CategorizationResult {
  suggestedAccount: string;
  confidence: number;
  description: string;
  journalEntries: Array<{
    accountId: string;
    debit?: number;
    credit?: number;
  }>;
}

/**
 * Fallback categorization service using rule-based logic
 * Used when AI service is unavailable
 */
export class FallbackCategorizationService {
  private static readonly CATEGORIZATION_RULES = [
    // Income patterns
    {
      patterns: ['salary', 'payroll', 'wages', 'income', 'payment received'],
      accountType: 'REVENUE',
      confidence: 0.8,
      description: 'Income/Revenue transaction'
    },
    
    // Expense patterns
    {
      patterns: ['office supplies', 'supplies', 'stationery', 'equipment'],
      accountType: 'EXPENSE',
      subType: 'office_supplies',
      confidence: 0.7,
      description: 'Office supplies expense'
    },
    
    {
      patterns: ['rent', 'lease', 'rental'],
      accountType: 'EXPENSE',
      subType: 'rent',
      confidence: 0.9,
      description: 'Rent/Lease expense'
    },
    
    {
      patterns: ['utilities', 'electricity', 'gas', 'water', 'internet', 'phone'],
      accountType: 'EXPENSE',
      subType: 'utilities',
      confidence: 0.8,
      description: 'Utilities expense'
    },
    
    {
      patterns: ['travel', 'hotel', 'flight', 'uber', 'taxi', 'mileage'],
      accountType: 'EXPENSE',
      subType: 'travel',
      confidence: 0.7,
      description: 'Travel expense'
    },
    
    {
      patterns: ['meal', 'restaurant', 'food', 'lunch', 'dinner', 'catering'],
      accountType: 'EXPENSE',
      subType: 'meals',
      confidence: 0.6,
      description: 'Meals and entertainment'
    },
    
    // Asset patterns
    {
      patterns: ['deposit', 'transfer in', 'cash deposit'],
      accountType: 'ASSET',
      confidence: 0.8,
      description: 'Cash deposit'
    },
    
    // Liability patterns
    {
      patterns: ['loan payment', 'credit card', 'mortgage', 'interest'],
      accountType: 'LIABILITY',
      confidence: 0.7,
      description: 'Loan/Credit payment'
    }
  ];

  /**
   * Categorize transaction using rule-based logic
   */
  static async categorizeTransaction(
    transaction: BankTransaction,
    availableAccounts: ChartOfAccount[]
  ): Promise<CategorizationResult> {
    try {
      const description = (transaction.description || '').toLowerCase();
      const amount = Math.abs(transaction.amount);
      
      // Find matching rule
      const matchingRule = this.findMatchingRule(description);
      
      if (!matchingRule) {
        return this.createDefaultCategorization(transaction, availableAccounts);
      }

      // Find appropriate account
      const suggestedAccount = this.findAccountByType(
        availableAccounts,
        matchingRule.accountType,
        matchingRule.subType
      );

      if (!suggestedAccount) {
        return this.createDefaultCategorization(transaction, availableAccounts);
      }

      // Create journal entries based on transaction type
      const journalEntries = this.createJournalEntries(
        transaction,
        suggestedAccount,
        availableAccounts
      );

      return {
        suggestedAccount: suggestedAccount.id,
        confidence: matchingRule.confidence,
        description: matchingRule.description,
        journalEntries
      };

    } catch (error) {
      console.error('Fallback categorization failed:', error);
      return this.createDefaultCategorization(transaction, availableAccounts);
    }
  }

  /**
   * Find matching categorization rule
   */
  private static findMatchingRule(description: string) {
    return this.CATEGORIZATION_RULES.find(rule =>
      rule.patterns.some(pattern => description.includes(pattern))
    );
  }

  /**
   * Find account by type and subtype
   */
  private static findAccountByType(
    accounts: ChartOfAccount[],
    accountType: string,
    subType?: string
  ): ChartOfAccount | undefined {
    // First try to find by subtype if provided
    if (subType) {
      const accountBySubType = accounts.find(account =>
        account.account_type === accountType &&
        account.account_name.toLowerCase().includes(subType)
      );
      if (accountBySubType) return accountBySubType;
    }

    // Fallback to finding by account type
    return accounts.find(account => account.account_type === accountType);
  }

  /**
   * Create journal entries for the transaction
   */
  private static createJournalEntries(
    transaction: BankTransaction,
    suggestedAccount: ChartOfAccount,
    availableAccounts: ChartOfAccount[]
  ) {
    const amount = Math.abs(transaction.amount);
    const isDebit = transaction.amount < 0; // Negative amount = money going out = debit to expense
    
    // Find cash/bank account
    const bankAccount = availableAccounts.find(account =>
      account.account_type === 'ASSET' &&
      (account.account_name.toLowerCase().includes('cash') ||
       account.account_name.toLowerCase().includes('bank') ||
       account.account_name.toLowerCase().includes('checking'))
    );

    if (!bankAccount) {
      throw new BusinessLogicError(
        'No bank/cash account found for transaction',
        { transactionId: transaction.id },
        ErrorCode.BUSINESS_RULE_VIOLATION
      );
    }

    const journalEntries = [];

    if (isDebit) {
      // Money going out: Debit expense/asset, Credit bank
      journalEntries.push(
        { accountId: suggestedAccount.id, debit: amount },
        { accountId: bankAccount.id, credit: amount }
      );
    } else {
      // Money coming in: Debit bank, Credit revenue/liability
      journalEntries.push(
        { accountId: bankAccount.id, debit: amount },
        { accountId: suggestedAccount.id, credit: amount }
      );
    }

    return journalEntries;
  }

  /**
   * Create default categorization when no rules match
   */
  private static createDefaultCategorization(
    transaction: BankTransaction,
    availableAccounts: ChartOfAccount[]
  ): CategorizationResult {
    const amount = Math.abs(transaction.amount);
    const isDebit = transaction.amount < 0;

    // Default to miscellaneous expense or revenue
    const defaultAccountType = isDebit ? 'EXPENSE' : 'REVENUE';
    const defaultAccount = availableAccounts.find(account =>
      account.account_type === defaultAccountType &&
      (account.account_name.toLowerCase().includes('miscellaneous') ||
       account.account_name.toLowerCase().includes('other'))
    );

    if (!defaultAccount) {
      throw new BusinessLogicError(
        'No suitable default account found for transaction',
        { 
          transactionId: transaction.id,
          accountType: defaultAccountType 
        },
        ErrorCode.BUSINESS_RULE_VIOLATION
      );
    }

    // Find bank account
    const bankAccount = availableAccounts.find(account =>
      account.account_type === 'ASSET' &&
      (account.account_name.toLowerCase().includes('cash') ||
       account.account_name.toLowerCase().includes('bank'))
    );

    if (!bankAccount) {
      throw new BusinessLogicError(
        'No bank account found for transaction',
        { transactionId: transaction.id },
        ErrorCode.BUSINESS_RULE_VIOLATION
      );
    }

    const journalEntries = [];
    
    if (isDebit) {
      journalEntries.push(
        { accountId: defaultAccount.id, debit: amount },
        { accountId: bankAccount.id, credit: amount }
      );
    } else {
      journalEntries.push(
        { accountId: bankAccount.id, debit: amount },
        { accountId: defaultAccount.id, credit: amount }
      );
    }

    return {
      suggestedAccount: defaultAccount.id,
      confidence: 0.3, // Low confidence for default categorization
      description: `Default categorization - ${isDebit ? 'Expense' : 'Revenue'} transaction`,
      journalEntries
    };
  }

  /**
   * Get categorization statistics
   */
  static getCategorizationStats() {
    return {
      totalRules: this.CATEGORIZATION_RULES.length,
      rulesByType: this.CATEGORIZATION_RULES.reduce((acc, rule) => {
        acc[rule.accountType] = (acc[rule.accountType] || 0) + 1;
        return acc;
      }, {} as Record<string, number>),
      averageConfidence: this.CATEGORIZATION_RULES.reduce((sum, rule) => sum + rule.confidence, 0) / this.CATEGORIZATION_RULES.length
    };
  }

  /**
   * Add custom categorization rule
   */
  static addCustomRule(rule: {
    patterns: string[];
    accountType: string;
    subType?: string;
    confidence: number;
    description: string;
  }) {
    this.CATEGORIZATION_RULES.push(rule);
    console.log('Added custom categorization rule:', rule);
  }
}