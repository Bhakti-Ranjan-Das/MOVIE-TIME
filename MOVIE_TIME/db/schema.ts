import {sqliteTable,text,integer,primaryKey} from "drizzle-orm/sqlite-core";
export const movieLibrary=sqliteTable("movie_library",{
 userId:text("user_id").primaryKey(),stateJson:text("state_json").notNull(),
 revision:integer("revision").notNull().default(0),recentBatches:text("recent_batches").notNull().default("[]"),updatedAt:integer("updated_at").notNull()
});

export const movieLibraryBatches=sqliteTable("movie_library_batches",{
 userId:text("user_id").notNull(),batchId:text("batch_id").notNull(),
 revision:integer("revision").notNull(),appliedAt:integer("applied_at").notNull()
},t=>[primaryKey({columns:[t.userId,t.batchId]})]);
export const moviePosterCache=sqliteTable("movie_poster_cache",{
 sourceKey:text("source_key").primaryKey(),referenceJson:text("reference_json").notNull(),
 expiresAt:integer("expires_at").notNull()
});
