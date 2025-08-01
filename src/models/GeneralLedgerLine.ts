import { Entity, PrimaryKey, Property, ManyToOne } from "@mikro-orm/core";
import { GeneralLedgerEntry } from "./GeneralLedgerEntry";
import { ChartOfAccount } from "./ChartOfAccount";

@Entity()
export class GeneralLedgerLine {
  @PrimaryKey()
  id!: string;


  @ManyToOne(() => GeneralLedgerEntry)
  entry!: GeneralLedgerEntry;


  @ManyToOne(() => ChartOfAccount)
  account!: ChartOfAccount;

  @Property({ type: "numeric", nullable: true })
  debit?: number;

  @Property({ type: "numeric", nullable: true })
  credit?: number;
}
