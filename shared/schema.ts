import { sql } from "drizzle-orm";
import { pgTable, text, varchar, timestamp, integer, real, jsonb, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { relations } from "drizzle-orm";

// Import error types for API responses
export * from './errorTypes';

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  password: text("password").notNull(),
});

export const queries = pgTable("queries", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  status: text("status").notNull().default("processing"), // processing, completed, failed
  inputType: text("input_type").notNull(), // upload, url
  originalUrl: text("original_url"),
  filePath: text("file_path"),
  pHash: text("phash"),
  exifData: jsonb("exif_data"),
  imageWidth: integer("image_width"),
  imageHeight: integer("image_height"),
  fileSize: integer("file_size"),
  mimeType: text("mime_type"),
  processingTimeMs: integer("processing_time_ms"),
});

export const candidates = pgTable("candidates", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  queryId: varchar("query_id").references(() => queries.id, { onDelete: "cascade" }).notNull(),
  url: text("url").notNull(),
  domainType: text("domain_type").notNull(), // stock, author, portfolio, news, social, aggregator, unknown
  imageWidth: integer("image_width"),
  imageHeight: integer("image_height"),
  dates: jsonb("dates"), // meta_published, rss_pubdate, wayback_first, etc.
  evidence: jsonb("evidence"), // array of evidence types
  score: real("score").notNull(),
  rank: integer("rank").notNull(),
  title: text("title"),
  description: text("description"),
});

export const evidence = pgTable("evidence", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  candidateId: varchar("candidate_id").references(() => candidates.id, { onDelete: "cascade" }).notNull(),
  source: text("source").notNull(), // wayback, meta, rss, http_header, exif
  data: jsonb("data").notNull(),
  sha256Hash: text("sha256_hash"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const analysisMetrics = pgTable("analysis_metrics", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  queryId: varchar("query_id").references(() => queries.id, { onDelete: "cascade" }).notNull(),
  providerBreakdown: jsonb("provider_breakdown"), // vision, wayback, etc.
  totalLatencyMs: integer("total_latency_ms"),
  cacheHits: integer("cache_hits").default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Relations
export const queriesRelations = relations(queries, ({ many }) => ({
  candidates: many(candidates),
  metrics: many(analysisMetrics),
}));

export const candidatesRelations = relations(candidates, ({ one, many }) => ({
  query: one(queries, {
    fields: [candidates.queryId],
    references: [queries.id],
  }),
  evidence: many(evidence),
}));

export const evidenceRelations = relations(evidence, ({ one }) => ({
  candidate: one(candidates, {
    fields: [evidence.candidateId],
    references: [candidates.id],
  }),
}));

export const analysisMetricsRelations = relations(analysisMetrics, ({ one }) => ({
  query: one(queries, {
    fields: [analysisMetrics.queryId],
    references: [queries.id],
  }),
}));

// Insert schemas
export const insertUserSchema = createInsertSchema(users).pick({
  username: true,
  password: true,
});

export const insertQuerySchema = createInsertSchema(queries).omit({
  id: true,
  createdAt: true,
});

export const insertCandidateSchema = createInsertSchema(candidates).omit({
  id: true,
});

export const insertEvidenceSchema = createInsertSchema(evidence).omit({
  id: true,
  createdAt: true,
});

// Types
export type User = typeof users.$inferSelect;
export type InsertUser = z.infer<typeof insertUserSchema>;
export type Query = typeof queries.$inferSelect;
export type InsertQuery = z.infer<typeof insertQuerySchema>;
export type Candidate = typeof candidates.$inferSelect;
export type InsertCandidate = z.infer<typeof insertCandidateSchema>;
export type Evidence = typeof evidence.$inferSelect;
export type InsertEvidence = z.infer<typeof insertEvidenceSchema>;
export type AnalysisMetrics = typeof analysisMetrics.$inferSelect;

// API request/response schemas
export const checkImageSchema = z.object({
  imageUrl: z.string().url().optional(),
  uploadId: z.string().optional(),
  providers: z.array(z.string()).default(["vision", "wayback", "rss", "http"]),
  maxCandidates: z.number().max(50).default(25),
  timeoutSec: z.number().max(30).default(20),
  needSnapshot: z.boolean().default(true),
});

export type CheckImageRequest = z.infer<typeof checkImageSchema>;
