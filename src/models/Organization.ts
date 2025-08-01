import { Entity, PrimaryKey, Property } from "@mikro-orm/core";

@Entity()
export class Organization {
  @PrimaryKey()
  id!: string;

  @Property()
  name!: string;

  @Property({ type: "date" })
  created_at!: Date;

  @Property({ type: "date" })
  updated_at!: Date;
}
