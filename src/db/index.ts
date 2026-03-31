import Database from 'better-sqlite3';
import path from 'path';
import { ComparisonResult, ReportSummary, DiscoveredUrl } from '../types/index.js';

export class ComparisonDB {
  private db: Database.Database;

  constructor(dbPath: string) {
    this.db = new Database(dbPath);
    this.initialize();
  }

  private initialize(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS comparisons (
        id TEXT PRIMARY KEY,
        path TEXT NOT NULL,
        source_url TEXT NOT NULL,
        target_url TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        status TEXT NOT NULL,
        visual_result TEXT,
        content_result TEXT,
        performance_result TEXT,
        seo_result TEXT,
        ai_result TEXT,
        error TEXT
      );

      CREATE TABLE IF NOT EXISTS discovered_urls (
        path TEXT PRIMARY KEY,
        source_url TEXT NOT NULL,
        target_url TEXT NOT NULL,
        last_modified TEXT,
        priority REAL
      );

      CREATE TABLE IF NOT EXISTS runs (
        id TEXT PRIMARY KEY,
        source_base TEXT NOT NULL,
        target_base TEXT NOT NULL,
        start_time TEXT NOT NULL,
        end_time TEXT,
        status TEXT NOT NULL,
        config TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_comparisons_path ON comparisons(path);
      CREATE INDEX IF NOT EXISTS idx_comparisons_status ON comparisons(status);
    `);
  }

  saveDiscoveredUrls(urls: DiscoveredUrl[]): void {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO discovered_urls (path, source_url, target_url, last_modified, priority)
      VALUES (?, ?, ?, ?, ?)
    `);

    const insertMany = this.db.transaction((urls: DiscoveredUrl[]) => {
      for (const url of urls) {
        stmt.run(url.path, url.sourceUrl, url.targetUrl, url.lastModified || null, url.priority || null);
      }
    });

    insertMany(urls);
  }

  getDiscoveredUrls(): DiscoveredUrl[] {
    const rows = this.db.prepare('SELECT * FROM discovered_urls ORDER BY priority DESC').all() as any[];
    return rows.map(row => ({
      path: row.path,
      sourceUrl: row.source_url,
      targetUrl: row.target_url,
      lastModified: row.last_modified,
      priority: row.priority,
    }));
  }

  saveComparison(result: ComparisonResult): void {
    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO comparisons 
      (id, path, source_url, target_url, timestamp, status, visual_result, content_result, performance_result, seo_result, ai_result, error)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    stmt.run(
      result.id,
      result.path,
      result.sourceUrl,
      result.targetUrl,
      result.timestamp,
      result.status,
      result.visual ? JSON.stringify(result.visual) : null,
      result.content ? JSON.stringify(result.content) : null,
      result.performance ? JSON.stringify(result.performance) : null,
      result.seo ? JSON.stringify(result.seo) : null,
      result.ai ? JSON.stringify(result.ai) : null,
      result.error || null
    );
  }

  getComparison(id: string): ComparisonResult | null {
    const row = this.db.prepare('SELECT * FROM comparisons WHERE id = ?').get(id) as any;
    if (!row) return null;
    return this.rowToComparison(row);
  }

  getAllComparisons(): ComparisonResult[] {
    const rows = this.db.prepare('SELECT * FROM comparisons ORDER BY timestamp DESC').all() as any[];
    return rows.map(row => this.rowToComparison(row));
  }

  getComparisonsByStatus(status: string): ComparisonResult[] {
    const rows = this.db.prepare('SELECT * FROM comparisons WHERE status = ? ORDER BY timestamp DESC').all(status) as any[];
    return rows.map(row => this.rowToComparison(row));
  }

  getComparedPaths(): Set<string> {
    const rows = this.db.prepare("SELECT path FROM comparisons WHERE status = 'success'").all() as any[];
    return new Set(rows.map(row => row.path));
  }

  getFailedComparisons(): ComparisonResult[] {
    const rows = this.db.prepare(`
      SELECT * FROM comparisons 
      WHERE status = 'success' AND (
        json_extract(visual_result, '$.passed') = 0 OR
        json_extract(content_result, '$.textDiff.similarity') < 0.9
      )
      ORDER BY timestamp DESC
    `).all() as any[];
    return rows.map(row => this.rowToComparison(row));
  }

  getSummary(): ReportSummary {
    const stats = this.db.prepare(`
      SELECT 
        COUNT(*) as total,
        SUM(CASE WHEN status = 'success' THEN 1 ELSE 0 END) as compared,
        SUM(CASE WHEN status = 'success' AND json_extract(visual_result, '$.passed') = 1 THEN 1 ELSE 0 END) as passed,
        SUM(CASE WHEN status = 'error' THEN 1 ELSE 0 END) as errors,
        MIN(timestamp) as start_time,
        MAX(timestamp) as end_time
      FROM comparisons
    `).get() as any;

    const startTime = stats.start_time || new Date().toISOString();
    const endTime = stats.end_time || new Date().toISOString();
    const duration = new Date(endTime).getTime() - new Date(startTime).getTime();

    return {
      totalUrls: stats.total || 0,
      compared: stats.compared || 0,
      passed: stats.passed || 0,
      failed: (stats.compared || 0) - (stats.passed || 0),
      errors: stats.errors || 0,
      startTime,
      endTime,
      duration,
    };
  }

  clearAll(): void {
    this.db.exec('DELETE FROM comparisons');
    this.db.exec('DELETE FROM discovered_urls');
  }

  close(): void {
    this.db.close();
  }

  private rowToComparison(row: any): ComparisonResult {
    return {
      id: row.id,
      path: row.path,
      sourceUrl: row.source_url,
      targetUrl: row.target_url,
      timestamp: row.timestamp,
      status: row.status,
      visual: row.visual_result ? JSON.parse(row.visual_result) : null,
      content: row.content_result ? JSON.parse(row.content_result) : null,
      performance: row.performance_result ? JSON.parse(row.performance_result) : null,
      seo: row.seo_result ? JSON.parse(row.seo_result) : null,
      ai: row.ai_result ? JSON.parse(row.ai_result) : null,
      error: row.error,
    };
  }
}

export function createDB(outputDir: string): ComparisonDB {
  const dbPath = path.join(outputDir, 'comparison.db');
  return new ComparisonDB(dbPath);
}
