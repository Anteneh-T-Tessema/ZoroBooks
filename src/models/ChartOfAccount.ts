import { Entity, PrimaryKey, Property, ManyToOne, Check } from "@mikro-orm/core";
import { Organization } from "./Organization";

export enum AccountType {
  ASSET = 'ASSET',
  LIABILITY = 'LIABILITY',
  EQUITY = 'EQUITY',
  REVENUE = 'REVENUE',
  EXPENSE = 'EXPENSE'
}

export enum NormalBalance {
  DEBIT = 'DEBIT',
  CREDIT = 'CREDIT'
}

@Entity()
@Check({ expression: 'account_type IN (\'ASSET\', \'LIABILITY\', \'EQUITY\', \'REVENUE\', \'EXPENSE\')' })
@Check({ expression: 'normal_balance IN (\'DEBIT\', \'CREDIT\')' })
export class ChartOfAccount {
  @PrimaryKey()
  id!: string;

  @ManyToOne(() => Organization)
  organization!: Organization;

  @Property()
  account_name!: string;

  @Property()
  account_type!: AccountType;

  @Property({ nullable: true })
  account_code?: string;

  @Property({ nullable: true, length: 20 })
  account_number?: string;

  @ManyToOne(() => ChartOfAccount, { nullable: true })
  parent_account?: ChartOfAccount;

  @Property()
  normal_balance!: NormalBalance;

  @Property({ default: 1 })
  account_level!: number;

  @Property({ default: true })
  is_active!: boolean;

  @Property({ type: "date" })
  created_at!: Date;

  @Property({ type: "date" })
  updated_at!: Date;
}
