import { 
  users, queries, candidates, evidence, analysisMetrics,
  type User, type InsertUser, type Query, type InsertQuery,
  type Candidate, type InsertCandidate, type Evidence, type InsertEvidence,
  type AnalysisMetrics
} from "@shared/schema";
import { db } from "./db";
import { eq, desc, and } from "drizzle-orm";

export interface IStorage {
  // User operations
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  createUser(user: InsertUser): Promise<User>;
  
  // Query operations
  createQuery(query: InsertQuery): Promise<Query>;
  getQuery(id: string): Promise<Query | undefined>;
  updateQuery(id: string, updates: Partial<Query>): Promise<Query>;
  getRecentQueries(limit?: number): Promise<Query[]>;
  
  // Candidate operations
  createCandidate(candidate: InsertCandidate): Promise<Candidate>;
  getCandidate(id: string): Promise<Candidate | undefined>;
  getCandidatesByQuery(queryId: string): Promise<Candidate[]>;
  updateCandidate(id: string, updates: Partial<Candidate>): Promise<Candidate>;
  
  // Evidence operations
  createEvidence(evidence: InsertEvidence): Promise<Evidence>;
  getEvidenceByCandidate(candidateId: string): Promise<Evidence[]>;
  
  // Metrics operations
  createMetrics(metrics: Omit<AnalysisMetrics, 'id' | 'createdAt'>): Promise<AnalysisMetrics>;
}

export class DatabaseStorage implements IStorage {
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user || undefined;
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.username, username));
    return user || undefined;
  }

  async createUser(insertUser: InsertUser): Promise<User> {
    const [user] = await db
      .insert(users)
      .values(insertUser)
      .returning();
    return user;
  }

  async createQuery(query: InsertQuery): Promise<Query> {
    const [newQuery] = await db
      .insert(queries)
      .values(query)
      .returning();
    return newQuery;
  }

  async getQuery(id: string): Promise<Query | undefined> {
    const [query] = await db.select().from(queries).where(eq(queries.id, id));
    return query || undefined;
  }

  async updateQuery(id: string, updates: Partial<Query>): Promise<Query> {
    const [query] = await db
      .update(queries)
      .set(updates)
      .where(eq(queries.id, id))
      .returning();
    return query;
  }

  async getRecentQueries(limit = 10): Promise<Query[]> {
    return db
      .select()
      .from(queries)
      .orderBy(desc(queries.createdAt))
      .limit(limit);
  }

  async createCandidate(candidate: InsertCandidate): Promise<Candidate> {
    const [newCandidate] = await db
      .insert(candidates)
      .values(candidate)
      .returning();
    return newCandidate;
  }

  async getCandidate(id: string): Promise<Candidate | undefined> {
    const [candidate] = await db.select().from(candidates).where(eq(candidates.id, id));
    return candidate || undefined;
  }

  async getCandidatesByQuery(queryId: string): Promise<Candidate[]> {
    return db
      .select()
      .from(candidates)
      .where(eq(candidates.queryId, queryId))
      .orderBy(desc(candidates.score));
  }

  async updateCandidate(id: string, updates: Partial<Candidate>): Promise<Candidate> {
    const [candidate] = await db
      .update(candidates)
      .set(updates)
      .where(eq(candidates.id, id))
      .returning();
    return candidate;
  }

  async createEvidence(evidenceData: InsertEvidence): Promise<Evidence> {
    const [newEvidence] = await db
      .insert(evidence)
      .values(evidenceData)
      .returning();
    return newEvidence;
  }

  async getEvidenceByCandidate(candidateId: string): Promise<Evidence[]> {
    return db
      .select()
      .from(evidence)
      .where(eq(evidence.candidateId, candidateId));
  }

  async createMetrics(metrics: Omit<AnalysisMetrics, 'id' | 'createdAt'>): Promise<AnalysisMetrics> {
    const [newMetrics] = await db
      .insert(analysisMetrics)
      .values(metrics)
      .returning();
    return newMetrics;
  }
}

export const storage = new DatabaseStorage();
