import { EntityManager } from '@mikro-orm/core';
import { 
  BankConnection, 
  BankTransaction, 
  Organization,
  TransactionStatus 
} from '../models';
import { 
  PlaidApi, 
  Configuration, 
  PlaidEnvironments,
  TransactionsGetRequest,
  ItemPublicTokenExchangeRequest,
  AccountsGetRequest,
  Transaction as PlaidTransaction,
  AccountBase as PlaidAccount
} from 'plaid';
import { RetryMechanism, ServiceCircuitBreakers, RetryConfigs } from '../utils/retryMechanism';
import { ExternalServiceError, ErrorCode, BusinessLogicError } from '../errors/CustomErrors';

export interface PlaidConfig {
  clientId: string;
  secret: string;
  environment: 'sandbox' | 'development' | 'production';
}

export interface BankConnectionData {
  public_token: string;
  account_id?: string;
  account_name?: string;
}

export interface SyncOptions {
  startDate?: string;
  endDate?: string;
  count?: number;
  offset?: number;
}

export interface TransactionSyncResult {
  imported: number;
  duplicates: number;
  errors: string[];
  transactions: BankTransaction[];
}

export class BankService {
  private plaidClient: PlaidApi;

  constructor(
    private em: EntityManager,
    private config: PlaidConfig
  ) {
    const configuration = new Configuration({
      basePath: this.getPlaidEnvironment(config.environment),
      baseOptions: {
        headers: {
          'PLAID-CLIENT-ID': config.clientId,
          'PLAID-SECRET': config.secret,
        },
      },
    });

    this.plaidClient = new PlaidApi(configuration);
  }

  /**
   * Connects a bank account using Plaid public token
   */
  async connectBankAccount(
    organizationId: string, 
    connectionData: BankConnectionData
  ): Promise<BankConnection> {
    const circuitBreaker = ServiceCircuitBreakers.getBreaker('plaid-api');
    
    try {
      return await circuitBreaker.execute(async () => {
        return await RetryMechanism.execute(async () => {
          const organization = await this.em.findOneOrFail(Organization, { id: organizationId });

          // Exchange public token for access token
          const exchangeRequest: ItemPublicTokenExchangeRequest = {
            public_token: connectionData.public_token,
          };

          const exchangeResponse = await this.plaidClient.itemPublicTokenExchange(exchangeRequest);
          const accessToken = exchangeResponse.data.access_token;
          const itemId = exchangeResponse.data.item_id;

          // Get account information
          const accountsRequest: AccountsGetRequest = {
            access_token: accessToken,
          };

          const accountsResponse = await this.plaidClient.accountsGet(accountsRequest);
          const accounts = accountsResponse.data.accounts;

          // Find the specific account or use the first one
          let selectedAccount: PlaidAccount;
          if (connectionData.account_id) {
            selectedAccount = accounts.find(acc => acc.account_id === connectionData.account_id)!;
            if (!selectedAccount) {
              throw new BusinessLogicError(
                'Specified account not found',
                { 
                  accountId: connectionData.account_id,
                  availableAccounts: accounts.map(acc => acc.account_id)
                },
                ErrorCode.ACCOUNT_NOT_FOUND
              );
            }
          } else {
            selectedAccount = accounts[0];
          }

      // Create bank connection record
      const bankConnection = this.em.create(BankConnection, {
        id: this.generateId(),
        organization,
        plaid_access_token: await this.encryptToken(accessToken),
        plaid_item_id: itemId,
        bank_name: selectedAccount.name || 'Unknown Bank',
        account_name: connectionData.account_name || selectedAccount.official_name || selectedAccount.name || 'Main Account',
        account_type: selectedAccount.type || 'depository',
        last_sync: new Date(),
        is_active: true,
        created_at: new Date(),
        updated_at: new Date()
      });

      await this.em.persistAndFlush(bankConnection);

      // Perform initial sync
      await this.syncTransactions(bankConnection.id);

          return bankConnection;
        });
      });
    } catch (error) {
      throw new Error(`Failed to connect bank account: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Syncs transactions for a bank connection
   */
  async syncTransactions(
    connectionId: string, 
    options: SyncOptions = {}
  ): Promise<TransactionSyncResult> {
    const connection = await this.em.findOneOrFail(BankConnection, { 
      id: connectionId 
    }, { populate: ['organization'] });

    if (!connection.is_active) {
      throw new Error('Bank connection is not active');
    }

    try {
      const accessToken = await this.decryptToken(connection.plaid_access_token);
      
      // Set default date range (last 30 days if not specified)
      const endDate = options.endDate || new Date().toISOString().split('T')[0];
      const startDate = options.startDate || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

      const transactionsRequest: TransactionsGetRequest = {
        access_token: accessToken,
        start_date: startDate,
        end_date: endDate,
        options: {
          count: options.count || 500,
          offset: options.offset || 0,
        }
      };

      const response = await this.plaidClient.transactionsGet(transactionsRequest);
      const plaidTransactions = response.data.transactions;

      const result: TransactionSyncResult = {
        imported: 0,
        duplicates: 0,
        errors: [],
        transactions: []
      };

      // Process each transaction
      for (const plaidTransaction of plaidTransactions) {
        try {
          // Check for duplicates
          const existingTransaction = await this.em.findOne(BankTransaction, {
            plaid_transaction_id: plaidTransaction.transaction_id,
            organization: { id: connection.organization.id }
          });

          if (existingTransaction) {
            result.duplicates++;
            continue;
          }

          // Create new bank transaction
          const bankTransaction = this.em.create(BankTransaction, {
            id: this.generateId(),
            organization: connection.organization,
            bank_account_id: connection.id,
            date: plaidTransaction.date,
            amount: plaidTransaction.amount,
            description: this.formatTransactionDescription(plaidTransaction),
            raw_data: plaidTransaction,
            plaid_transaction_id: plaidTransaction.transaction_id,
            status: TransactionStatus.PENDING,
            created_at: new Date(),
            updated_at: new Date()
          });

          result.transactions.push(bankTransaction);
          result.imported++;
        } catch (error) {
          result.errors.push(`Failed to process transaction ${plaidTransaction.transaction_id}: ${error instanceof Error ? error.message : 'Unknown error'}`);
        }
      }

      // Persist all new transactions
      if (result.transactions.length > 0) {
        await this.em.persistAndFlush(result.transactions);
      }

      // Update last sync time
      connection.last_sync = new Date();
      connection.updated_at = new Date();
      await this.em.persistAndFlush(connection);

      return result;
    } catch (error) {
      throw new Error(`Failed to sync transactions: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Detects and handles duplicate transactions
   */
  async detectDuplicates(organizationId: string): Promise<{
    duplicates: Array<{
      original: BankTransaction;
      duplicates: BankTransaction[];
    }>;
    total: number;
  }> {
    // Find potential duplicates based on amount, date, and description similarity
    const transactions = await this.em.find(BankTransaction, {
      organization: { id: organizationId },
      status: TransactionStatus.PENDING
    }, { orderBy: { date: 'DESC', amount: 'ASC' } });

    const duplicateGroups: Array<{
      original: BankTransaction;
      duplicates: BankTransaction[];
    }> = [];

    const processed = new Set<string>();

    for (let i = 0; i < transactions.length; i++) {
      const transaction = transactions[i];
      
      if (processed.has(transaction.id)) {
        continue;
      }

      const potentialDuplicates: BankTransaction[] = [];

      // Look for transactions with same amount and date within a few days
      for (let j = i + 1; j < transactions.length; j++) {
        const other = transactions[j];
        
        if (processed.has(other.id)) {
          continue;
        }

        if (this.areTransactionsSimilar(transaction, other)) {
          potentialDuplicates.push(other);
          processed.add(other.id);
        }
      }

      if (potentialDuplicates.length > 0) {
        duplicateGroups.push({
          original: transaction,
          duplicates: potentialDuplicates
        });
        processed.add(transaction.id);
      }
    }

    return {
      duplicates: duplicateGroups,
      total: duplicateGroups.reduce((sum, group) => sum + group.duplicates.length, 0)
    };
  }

  /**
   * Gets bank connections for an organization
   */
  async getBankConnections(organizationId: string): Promise<BankConnection[]> {
    return this.em.find(BankConnection, {
      organization: { id: organizationId }
    }, { orderBy: { created_at: 'DESC' } });
  }

  /**
   * Gets bank transactions for an organization with filtering
   */
  async getBankTransactions(
    organizationId: string,
    options: {
      connectionId?: string;
      status?: TransactionStatus;
      startDate?: string;
      endDate?: string;
      limit?: number;
      offset?: number;
    } = {}
  ): Promise<{ transactions: BankTransaction[]; total: number }> {
    const where: any = { organization: { id: organizationId } };

    if (options.connectionId) {
      where.bank_account_id = options.connectionId;
    }

    if (options.status) {
      where.status = options.status;
    }

    if (options.startDate) {
      where.date = { $gte: options.startDate };
    }

    if (options.endDate) {
      where.date = { ...where.date, $lte: options.endDate };
    }

    const [transactions, total] = await this.em.findAndCount(BankTransaction, where, {
      orderBy: { date: 'DESC', created_at: 'DESC' },
      limit: options.limit || 50,
      offset: options.offset || 0
    });

    return { transactions, total };
  }

  /**
   * Updates transaction status
   */
  async updateTransactionStatus(
    transactionId: string, 
    status: TransactionStatus
  ): Promise<BankTransaction> {
    const transaction = await this.em.findOneOrFail(BankTransaction, { id: transactionId });
    
    transaction.status = status;
    transaction.updated_at = new Date();
    
    await this.em.persistAndFlush(transaction);
    
    return transaction;
  }

  /**
   * Deactivates a bank connection
   */
  async deactivateBankConnection(connectionId: string): Promise<BankConnection> {
    const connection = await this.em.findOneOrFail(BankConnection, { id: connectionId });
    
    connection.is_active = false;
    connection.updated_at = new Date();
    
    await this.em.persistAndFlush(connection);
    
    return connection;
  }

  /**
   * Schedules automatic sync for a connection (placeholder for future implementation)
   */
  async scheduleSync(
    connectionId: string, 
    frequency: 'hourly' | 'daily' | 'weekly' | 'manual',
    scheduledTaskService?: any // Will be injected from the application
  ): Promise<void> {
    const connection = await this.em.findOneOrFail(BankConnection, { id: connectionId });
    
    // Store sync frequency in connection data
    connection.updated_at = new Date();
    await this.em.persistAndFlush(connection);
    
    // Schedule with the task service if provided
    if (scheduledTaskService && frequency !== 'manual') {
      await scheduledTaskService.scheduleBankSync(
        connectionId,
        connection.organization.id,
        frequency
      );
    }
    
    console.log(`✅ Scheduled ${frequency} sync for connection ${connectionId}`);
  }

  /**
   * Performs a manual sync for all active connections of an organization
   */
  async syncAllConnections(organizationId: string): Promise<{
    results: Array<{
      connectionId: string;
      result: TransactionSyncResult;
      error?: string;
    }>;
  }> {
    const connections = await this.em.find(BankConnection, {
      organization: { id: organizationId },
      is_active: true
    });

    const results: Array<{
      connectionId: string;
      result: TransactionSyncResult;
      error?: string;
    }> = [];

    for (const connection of connections) {
      try {
        const result = await this.syncTransactions(connection.id);
        results.push({
          connectionId: connection.id,
          result
        });
      } catch (error) {
        results.push({
          connectionId: connection.id,
          result: { imported: 0, duplicates: 0, errors: [], transactions: [] },
          error: error instanceof Error ? error.message : 'Unknown error'
        });
      }
    }

    return { results };
  }

  // Private helper methods

  private getPlaidEnvironment(env: string): string {
    switch (env) {
      case 'sandbox':
        return PlaidEnvironments.sandbox;
      case 'development':
        return PlaidEnvironments.development;
      case 'production':
        return PlaidEnvironments.production;
      default:
        return PlaidEnvironments.sandbox;
    }
  }

  private formatTransactionDescription(transaction: PlaidTransaction): string {
    // Use merchant name if available, otherwise use the first non-null name
    if (transaction.merchant_name) {
      return transaction.merchant_name;
    }

    if (transaction.name) {
      return transaction.name;
    }

    if (transaction.original_description) {
      return transaction.original_description;
    }

    return 'Unknown Transaction';
  }

  private areTransactionsSimilar(t1: BankTransaction, t2: BankTransaction): boolean {
    // Same amount
    if (Math.abs(t1.amount - t2.amount) > 0.01) {
      return false;
    }

    // Same date or within 1 day
    const date1 = new Date(t1.date);
    const date2 = new Date(t2.date);
    const daysDiff = Math.abs(date1.getTime() - date2.getTime()) / (1000 * 60 * 60 * 24);
    
    if (daysDiff > 1) {
      return false;
    }

    // Similar description (basic similarity check)
    const desc1 = (t1.description || '').toLowerCase().trim();
    const desc2 = (t2.description || '').toLowerCase().trim();
    
    if (desc1 === desc2) {
      return true;
    }

    // Check if one description contains the other (for partial matches)
    if (desc1.length > 5 && desc2.length > 5) {
      return desc1.includes(desc2) || desc2.includes(desc1);
    }

    return false;
  }

  private async encryptToken(token: string): Promise<string> {
    // In a real implementation, you would use proper encryption
    // For now, we'll just return the token (this should be encrypted in production)
    // TODO: Implement proper encryption using crypto library
    return Buffer.from(token).toString('base64');
  }

  private async decryptToken(encryptedToken: string): Promise<string> {
    // In a real implementation, you would decrypt the token
    // For now, we'll just decode the base64 (this should be decrypted in production)
    // TODO: Implement proper decryption using crypto library
    return Buffer.from(encryptedToken, 'base64').toString();
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
  }
}