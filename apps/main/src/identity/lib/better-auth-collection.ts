import type { Collection } from "mongodb";
import type { Connection } from "mongoose";

/**
 * A collection that better-auth creates and names, read through the raw driver: no Mongoose
 * schema casts the ids, which better-auth stores as strings or as ObjectIds.
 */
export function betterAuthCollection(connection: Connection, name: string): Collection {
  const db = connection.db;
  if (!db) {
    throw new Error("Mongoose connection has no database handle");
  }
  return db.collection(name);
}
