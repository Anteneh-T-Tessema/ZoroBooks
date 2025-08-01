import { Entity, PrimaryKey, Property, ManyToOne, Check } from "@mikro-orm/core";
import { Organization } from "./Organization";
import { BankTransaction } from "./BankTransaction";
import { User } from "./User";

export enum EntryType {
  MANUAL = 'MANUAL',
  BANK_IMPORT = 'BANK_IMPORT',
  ADJUSTMENT = 'ADJUSTMENT'
}

export enum EntryStatus {
  DRAFT = 'DRAFT',
  POSTED = 'POSTED',
  REVERSED = 'REVERSED'
}

@Entity()
@Check({ expression: 'entry_type IN (\'MANUAL\', \'BANK_IMPORT\', \'ADJUSTMENT\')' })
@Check({ expression: 'status IN (\'DRAFT\', \'POSTED\', \'REVERSED\')' })
export class GeneralLedgerEntry {
  @PrimaryKey()
  id!: string;

  @ManyToOne(() => Organization)
  organization!: Organization;

  @Property({ type: "date" })
  date!: string;

  @Property()
  description!: string;

  @Property({ default: EntryType.MANUAL })
  entry_type!: EntryType;

  @Property({ default: EntryStatus.DRAFT })
  status!: EntryStatus;

  @Property({ nullable: true, length: 50 })
  reference_number?: string;

  @Property()
  created_by!: string;

  @ManyToOne(() => User)
  user!: User;

  @ManyToOne(() => BankTransaction, { nullable: true })
  linked_transaction?: BankTransaction;

  @ManyToOne(() => GeneralLedgerEntry, { nullable: true })
  reversal_entry?: GeneralLedgerEntry;

  @Property({ type: "date" })
  created_at!: Date;

  @Property({ type: "date" })
  updated_at!: Date;
}
