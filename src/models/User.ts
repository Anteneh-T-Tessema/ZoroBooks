import { Entity, PrimaryKey, Property, ManyToOne } from "@mikro-orm/core";
import { Organization } from "./Organization";

@Entity()
export class User {
  @PrimaryKey()
  id!: string;


  @ManyToOne(() => Organization)
  organization!: Organization;

  @Property()
  email!: string;

  @Property()
  password_hash!: string;

  @Property()
  role!: string;

  @Property({ type: "date" })
  created_at!: Date;

  @Property({ type: "date" })
  updated_at!: Date;
}
