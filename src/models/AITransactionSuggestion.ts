import { Entity, PrimaryKey, Property, ManyToOne, Check } from "@mikro-orm/core";
import { BankTransaction } from "./BankTransaction";

export enum SuggestionStatus {
  PENDING = 'PENDING',
  APPROVED = 'APPROVED',
  REJECTED = 'REJECTED'
}

export interface SuggestedEntry {
  account_id: string;
  debit?: number;
  credit?: number;
}

@Entity()
@Check({ expression: 'status IN (\'PENDING\', \'APPROVED\', \'REJECTED\')' })
@Check({ expression: 'confidence_score >= 0 AND confidence_score <= 1' })
export class AITransactionSuggestion {
  @PrimaryKey()
  id!: string;

  @ManyToOne(() => BankTransaction)
  bank_transaction!: BankTransaction;

  @Property()
  suggested_description!: string;

  @Property({ type: 'json' })
  suggested_entries!: SuggestedEntry[];

  @Property({ type: 'numeric', columnType: 'decimal(3,2)' })
  confidence_score!: number;

  @Property({ default: SuggestionStatus.PENDING })
  status!: SuggestionStatus;

  @Property({ type: "date" })
  created_at!: Date;

  @Property({ type: "date" })
  updated_at!: Date;
}