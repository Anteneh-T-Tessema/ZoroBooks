import { EntityManager } from '@mikro-orm/core';
import { 
  GeneralLedgerEntry, 
  GeneralLedgerLine, 
  ChartOfAccount, 
  Organization, 
  User,
  BankTransaction,
  EntryType, 
  EntryStatus 
} from '../models';

export interface JournalEntryLineData {
  account_id: string;
  debit?: number;
  credit?: number;
}

export interface CreateJournalEntryData {
  date: string;
  description: string;
  entry_type?: EntryType;
  reference_number?: string;
  linked_transaction_id?: string;
  lines: JournalEntryLineData[];
}

export interface JournalEntryWithLines {
  entry: GeneralLedgerEntry;
  lines: GeneralLedgerLine[];
}

export class JournalService {
  constructor(private em: EntityManager) {}

  /**
   * Creates a new journal entry with validation
   */
  async createJournalEntry(
    organizationId: string, 
    userId: string, 
    entryData: CreateJournalEntryData
  ): Promise<JournalEntryWithLines> {
    // Validate the entry data
    await this.validateJournalEntryData(organizationId, entryData);

    // Validate double-entry rules
    this.validateDoubleEntry(entryData.lines);

    // Get required entities
    const organization = await this.em.findOneOrFail(Organization, { id: organizationId });
    const user = await this.em.findOneOrFail(User, { id: userId });

    // Get linked transaction if provided
    let linkedTransaction: BankTransaction | null = null;
    if (entryData.linked_transaction_id) {
      linkedTransaction = await this.em.findOneOrFail(BankTransaction, { 
        id: entryData.linked_transaction_id,
        organization: { id: organizationId }
      });
    }

    // Create the journal entry
    const entry = this.em.create(GeneralLedgerEntry, {
      id: this.generateId(),
      organization,
      date: entryData.date,
      description: entryData.description,
      entry_type: entryData.entry_type || EntryType.MANUAL,
      status: EntryStatus.DRAFT,
      reference_number: entryData.reference_number,
      created_by: userId,
      user,
      linked_transaction: linkedTransaction,
      created_at: new Date(),
      updated_at: new Date()
    });

    // Create the journal entry lines
    const lines: GeneralLedgerLine[] = [];
    for (const lineData of entryData.lines) {
      const account = await this.em.findOneOrFail(ChartOfAccount, { 
        id: lineData.account_id,
        organization: { id: organizationId },
        is_active: true
      });

      const line = this.em.create(GeneralLedgerLine, {
        id: this.generateId(),
        entry,
        account,
        debit: lineData.debit || null,
        credit: lineData.credit || null
      });

      lines.push(line);
    }

    // Persist everything
    await this.em.persistAndFlush([entry, ...lines]);

    return { entry, lines };
  }

  /**
   * Validates double-entry bookkeeping rules
   */
  validateDoubleEntry(lines: JournalEntryLineData[]): void {
    if (lines.length < 2) {
      throw new Error('Journal entry must have at least 2 lines');
    }

    let totalDebits = 0;
    let totalCredits = 0;
    let hasDebit = false;
    let hasCredit = false;

    for (const line of lines) {
      // Each line must have either debit or credit, but not both
      if (line.debit && line.credit) {
        throw new Error('A line cannot have both debit and credit amounts');
      }

      if (!line.debit && !line.credit) {
        throw new Error('Each line must have either a debit or credit amount');
      }

      // Amounts must be positive
      if (line.debit && line.debit <= 0) {
        throw new Error('Debit amounts must be positive');
      }

      if (line.credit && line.credit <= 0) {
        throw new Error('Credit amounts must be positive');
      }

      // Accumulate totals
      if (line.debit) {
        totalDebits += line.debit;
        hasDebit = true;
      }

      if (line.credit) {
        totalCredits += line.credit;
        hasCredit = true;
      }
    }

    // Must have both debits and credits
    if (!hasDebit || !hasCredit) {
      throw new Error('Journal entry must have both debit and credit entries');
    }

    // Debits must equal credits (with small tolerance for floating point precision)
    const difference = Math.abs(totalDebits - totalCredits);
    if (difference > 0.01) {
      throw new Error(`Journal entry is not balanced. Debits: ${totalDebits}, Credits: ${totalCredits}`);
    }
  }

  /**
   * Posts a journal entry, making it immutable
   */
  async postEntry(entryId: string): Promise<GeneralLedgerEntry> {
    const entry = await this.em.findOneOrFail(GeneralLedgerEntry, { id: entryId });

    if (entry.status === EntryStatus.POSTED) {
      throw new Error('Entry is already posted');
    }

    if (entry.status === EntryStatus.REVERSED) {
      throw new Error('Cannot post a reversed entry');
    }

    // Validate the entry is still balanced
    const lines = await this.em.find(GeneralLedgerLine, { entry: { id: entryId } });
    const lineData = lines.map(line => ({
      account_id: line.account.id,
      debit: line.debit || undefined,
      credit: line.credit || undefined
    }));

    this.validateDoubleEntry(lineData);

    // Post the entry
    entry.status = EntryStatus.POSTED;
    entry.updated_at = new Date();

    await this.em.persistAndFlush(entry);

    return entry;
  }

  /**
   * Reverses a posted journal entry by creating a reversing entry
   */
  async reverseEntry(entryId: string, reason: string, userId: string): Promise<JournalEntryWithLines> {
    const originalEntry = await this.em.findOneOrFail(GeneralLedgerEntry, { 
      id: entryId 
    }, { populate: ['organization', 'user'] });

    if (originalEntry.status !== EntryStatus.POSTED) {
      throw new Error('Can only reverse posted entries');
    }

    if (originalEntry.reversal_entry) {
      throw new Error('Entry has already been reversed');
    }

    // Get the original lines
    const originalLines = await this.em.find(GeneralLedgerLine, { 
      entry: { id: entryId } 
    }, { populate: ['account'] });

    // Create reversing lines (swap debits and credits)
    const reversingLines: JournalEntryLineData[] = originalLines.map(line => ({
      account_id: line.account.id,
      debit: line.credit || undefined,
      credit: line.debit || undefined
    }));

    // Create the reversing entry
    const reversingEntryData: CreateJournalEntryData = {
      date: new Date().toISOString().split('T')[0], // Today's date
      description: `REVERSAL: ${originalEntry.description} - ${reason}`,
      entry_type: EntryType.ADJUSTMENT,
      reference_number: `REV-${originalEntry.reference_number || originalEntry.id}`,
      lines: reversingLines
    };

    const reversingEntry = await this.createJournalEntry(
      originalEntry.organization.id,
      userId,
      reversingEntryData
    );

    // Post the reversing entry immediately
    await this.postEntry(reversingEntry.entry.id);

    // Mark the original entry as reversed and link to the reversing entry
    originalEntry.status = EntryStatus.REVERSED;
    originalEntry.reversal_entry = reversingEntry.entry;
    originalEntry.updated_at = new Date();

    await this.em.persistAndFlush(originalEntry);

    return reversingEntry;
  }

  /**
   * Gets journal entries for an organization with optional filtering
   */
  async getJournalEntries(
    organizationId: string,
    options: {
      startDate?: string;
      endDate?: string;
      status?: EntryStatus;
      entryType?: EntryType;
      limit?: number;
      offset?: number;
    } = {}
  ): Promise<{ entries: JournalEntryWithLines[]; total: number }> {
    const where: any = { organization: { id: organizationId } };

    if (options.startDate) {
      where.date = { $gte: options.startDate };
    }

    if (options.endDate) {
      where.date = { ...where.date, $lte: options.endDate };
    }

    if (options.status) {
      where.status = options.status;
    }

    if (options.entryType) {
      where.entry_type = options.entryType;
    }

    const [entries, total] = await this.em.findAndCount(GeneralLedgerEntry, where, {
      populate: ['user', 'linked_transaction'],
      orderBy: { date: 'DESC', created_at: 'DESC' },
      limit: options.limit || 50,
      offset: options.offset || 0
    });

    // Get lines for each entry
    const entriesWithLines: JournalEntryWithLines[] = [];
    for (const entry of entries) {
      const lines = await this.em.find(GeneralLedgerLine, { 
        entry: { id: entry.id } 
      }, { populate: ['account'] });

      entriesWithLines.push({ entry, lines });
    }

    return { entries: entriesWithLines, total };
  }

  /**
   * Gets a specific journal entry with its lines
   */
  async getJournalEntry(entryId: string): Promise<JournalEntryWithLines> {
    const entry = await this.em.findOneOrFail(GeneralLedgerEntry, { id: entryId }, {
      populate: ['organization', 'user', 'linked_transaction', 'reversal_entry']
    });

    const lines = await this.em.find(GeneralLedgerLine, { 
      entry: { id: entryId } 
    }, { populate: ['account'] });

    return { entry, lines };
  }

  /**
   * Updates a draft journal entry
   */
  async updateJournalEntry(
    entryId: string, 
    updateData: Partial<CreateJournalEntryData>
  ): Promise<JournalEntryWithLines> {
    const entry = await this.em.findOneOrFail(GeneralLedgerEntry, { id: entryId });

    if (entry.status !== EntryStatus.DRAFT) {
      throw new Error('Can only update draft entries');
    }

    // Update entry fields
    if (updateData.date) entry.date = updateData.date;
    if (updateData.description) entry.description = updateData.description;
    if (updateData.reference_number) entry.reference_number = updateData.reference_number;
    entry.updated_at = new Date();

    // Update lines if provided
    if (updateData.lines) {
      // Validate new lines
      this.validateDoubleEntry(updateData.lines);

      // Remove existing lines
      const existingLines = await this.em.find(GeneralLedgerLine, { entry: { id: entryId } });
      await this.em.removeAndFlush(existingLines);

      // Create new lines
      const newLines: GeneralLedgerLine[] = [];
      for (const lineData of updateData.lines) {
        const account = await this.em.findOneOrFail(ChartOfAccount, { 
          id: lineData.account_id,
          organization: entry.organization,
          is_active: true
        });

        const line = this.em.create(GeneralLedgerLine, {
          id: this.generateId(),
          entry,
          account,
          debit: lineData.debit || null,
          credit: lineData.credit || null
        });

        newLines.push(line);
      }

      await this.em.persistAndFlush([entry, ...newLines]);
      return { entry, lines: newLines };
    } else {
      await this.em.persistAndFlush(entry);
      const lines = await this.em.find(GeneralLedgerLine, { 
        entry: { id: entryId } 
      }, { populate: ['account'] });
      return { entry, lines };
    }
  }

  /**
   * Deletes a draft journal entry
   */
  async deleteJournalEntry(entryId: string): Promise<void> {
    const entry = await this.em.findOneOrFail(GeneralLedgerEntry, { id: entryId });

    if (entry.status !== EntryStatus.DRAFT) {
      throw new Error('Can only delete draft entries');
    }

    // Delete lines first (due to foreign key constraints)
    const lines = await this.em.find(GeneralLedgerLine, { entry: { id: entryId } });
    await this.em.removeAndFlush([...lines, entry]);
  }

  /**
   * Gets trial balance for an organization at a specific date
   */
  async getTrialBalance(organizationId: string, asOfDate: string): Promise<{
    accounts: Array<{
      account: ChartOfAccount;
      debit_balance: number;
      credit_balance: number;
    }>;
    total_debits: number;
    total_credits: number;
  }> {
    // Get all posted entries up to the specified date
    const entries = await this.em.find(GeneralLedgerEntry, {
      organization: { id: organizationId },
      status: EntryStatus.POSTED,
      date: { $lte: asOfDate }
    });

    const entryIds = entries.map(e => e.id);

    // Get all lines for these entries
    const lines = await this.em.find(GeneralLedgerLine, {
      entry: { id: { $in: entryIds } }
    }, { populate: ['account'] });

    // Group by account and calculate balances
    const accountBalances = new Map<string, {
      account: ChartOfAccount;
      total_debits: number;
      total_credits: number;
    }>();

    for (const line of lines) {
      const accountId = line.account.id;
      
      if (!accountBalances.has(accountId)) {
        accountBalances.set(accountId, {
          account: line.account,
          total_debits: 0,
          total_credits: 0
        });
      }

      const balance = accountBalances.get(accountId)!;
      if (line.debit) {
        balance.total_debits += line.debit;
      }
      if (line.credit) {
        balance.total_credits += line.credit;
      }
    }

    // Convert to result format
    const accounts = Array.from(accountBalances.values()).map(balance => ({
      account: balance.account,
      debit_balance: balance.total_debits > balance.total_credits ? 
        balance.total_debits - balance.total_credits : 0,
      credit_balance: balance.total_credits > balance.total_debits ? 
        balance.total_credits - balance.total_debits : 0
    }));

    // Calculate totals
    const total_debits = accounts.reduce((sum, acc) => sum + acc.debit_balance, 0);
    const total_credits = accounts.reduce((sum, acc) => sum + acc.credit_balance, 0);

    return {
      accounts: accounts.sort((a, b) => 
        a.account.account_number?.localeCompare(b.account.account_number || '') || 0
      ),
      total_debits,
      total_credits
    };
  }

  // Private helper methods

  private async validateJournalEntryData(
    organizationId: string, 
    entryData: CreateJournalEntryData
  ): Promise<void> {
    // Validate date format
    if (!entryData.date.match(/^\d{4}-\d{2}-\d{2}$/)) {
      throw new Error('Date must be in YYYY-MM-DD format');
    }

    // Validate description
    if (!entryData.description.trim()) {
      throw new Error('Description is required');
    }

    // Validate that all accounts exist and are active
    for (const line of entryData.lines) {
      const account = await this.em.findOne(ChartOfAccount, {
        id: line.account_id,
        organization: { id: organizationId }
      });

      if (!account) {
        throw new Error(`Account with ID ${line.account_id} not found`);
      }

      if (!account.is_active) {
        throw new Error(`Account ${account.account_name} is not active`);
      }
    }

    // Validate linked transaction if provided
    if (entryData.linked_transaction_id) {
      const transaction = await this.em.findOne(BankTransaction, {
        id: entryData.linked_transaction_id,
        organization: { id: organizationId }
      });

      if (!transaction) {
        throw new Error('Linked bank transaction not found');
      }
    }
  }

  private generateId(): string {
    return Math.random().toString(36).substring(2) + Date.now().toString(36);
  }
}