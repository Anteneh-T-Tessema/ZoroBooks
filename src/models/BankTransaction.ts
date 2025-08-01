import { Entity, PrimaryKey, Property, ManyToOne, Check } from "@mikro-orm/core";
import { Organization } from "./Organization";

export enum TransactionStatus {
  PENDING = 'PENDING',
  CATEGORIZED = 'CATEGORIZED',
  POSTED = 'POSTED',
  IGNORED = 'IGNORED'
}

@Entity()
@Check({ expression: 'status IN (\'PENDING\', \'CATEGORIZED\', \'POSTED\', \'IGNORED\')' })
export class BankTransaction {
  @PrimaryKey()
  id!: string;

  @ManyToOne(() => Organization)
  organization!: Organization;

  @Property()
  bank_account_id!: string;

  @Property({ type: "date" })
  date!: string;

  @Property({ type: "numeric" })
  amount!: number;

  @Property({ nullable: true })
  description?: string;

  @Property({ type: "json", nullable: true })
  raw_data?: object;

  @Property({ nullable: true })
  matched_entry_id?: string;

  @Property({ nullable: true, unique: true })
  plaid_transaction_id?: string;

  @Property({ type: "numeric", nullable: true })
  category_confidence?: number;

  @Property({ default: TransactionStatus.PENDING })
  status!: TransactionStatus;

  @Property({ type: "date" })
  created_at!: Date;

  @Property({ type: "date" })
  updated_at!: Date;
}
