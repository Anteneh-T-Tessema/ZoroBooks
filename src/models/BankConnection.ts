import { Entity, PrimaryKey, Property, ManyToOne, BeforeCreate, BeforeUpdate } from "@mikro-orm/core";
import { Organization } from "./Organization";
import { EncryptionUtils } from "../utils/encryption";

@Entity()
export class BankConnection {
  @PrimaryKey()
  id!: string;

  @ManyToOne(() => Organization)
  organization!: Organization;

  @Property()
  private _plaid_access_token!: string; // Encrypted storage

  @Property()
  plaid_item_id!: string;

  @Property()
  bank_name!: string;

  @Property()
  account_name!: string;

  @Property()
  account_type!: string;

  @Property({ type: "date" })
  last_sync!: Date;

  @Property({ default: true })
  is_active!: boolean;

  @Property({ type: "date" })
  created_at!: Date;

  @Property({ type: "date" })
  updated_at!: Date;

  // Getter and setter for encrypted plaid_access_token
  get plaid_access_token(): string {
    return EncryptionUtils.decrypt(this._plaid_access_token);
  }

  set plaid_access_token(value: string) {
    this._plaid_access_token = EncryptionUtils.encrypt(value);
  }

  @BeforeCreate()
  @BeforeUpdate()
  setTimestamps() {
    if (!this.created_at) {
      this.created_at = new Date();
    }
    this.updated_at = new Date();
  }
}