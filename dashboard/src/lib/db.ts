import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

// Cache databases by path
const dbCache = new Map<string, Database.Database>();

export function findReportsDir(customPath?: string | null): string | null {
  // Check custom path first
  if (customPath) {
    const dbPath = path.join(customPath, 'comparison.db');
    if (fs.existsSync(dbPath)) {
      return customPath;
    }
  }
  
  // Check environment variable
  if (process.env.REPORTS_DIR) {
    const dbPath = path.join(process.env.REPORTS_DIR, 'comparison.db');
    if (fs.existsSync(dbPath)) {
      return process.env.REPORTS_DIR;
    }
  }
  
  // Check common locations relative to dashboard
  const possiblePaths = [
    path.join(process.cwd(), '..', 'reports'),
    path.join(process.cwd(), '..', 'reports', 'achtungpanzer'),
    path.join(process.cwd(), 'reports'),
    './reports',
    '../reports',
    '../reports/achtungpanzer',
  ];
  
  for (const p of possiblePaths) {
    const resolved = path.resolve(p);
    const dbPath = path.join(resolved, 'comparison.db');
    if (fs.existsSync(dbPath)) {
      return resolved;
    }
  }
  
  return null;
}

export interface ComparisonResult {
  id: string;
  path: string;
  sourceUrl: string;
  targetUrl: string;
  timestamp: string;
  status: 'success' | 'error' | 'pending';
  visual: VisualResult | null;
  content: ContentResult | null;
  performance: PerformanceResult | null;
  seo: SEOResult | null;
  ai: AIAnalysisResult | null;
  error?: string;
}

export interface VisualResult {
  diffPercentage: number;
  diffPixels: number;
  totalPixels: number;
  passed: boolean;
  screenshots: {
    source: string;
    target: string;
    diff: string;
  };
  viewport: string;
}

export interface ContentResult {
  htmlDiff: { added: number; removed: number; changed: number };
  textDiff: { similarity: number; addedWords: number; removedWords: number };
  links: { source: string[]; target: string[]; broken: string[]; added: string[]; removed: string[] };
  images: { source: string[]; target: string[]; missing: string[]; added: string[] };
}

export interface PerformanceResult {
  source: PerformanceMetrics;
  target: PerformanceMetrics;
  comparison: { loadTimeDiff: number; lcpDiff: number; clsDiff: number; ttfbDiff: number };
}

export interface PerformanceMetrics {
  loadTime: number;
  ttfb: number;
  lcp: number;
  cls: number;
  fcp: number;
  tbt: number;
  speedIndex: number;
}

export interface SEOResult {
  source: SEOData;
  target: SEOData;
  issues: SEOIssue[];
}

export interface SEOData {
  title: string;
  description: string;
  canonical: string;
  robots: string;
  ogTags: Record<string, string>;
  twitterTags: Record<string, string>;
  h1: string[];
  structuredData: object[];
}

export interface SEOIssue {
  type: 'missing' | 'changed' | 'invalid';
  field: string;
  sourceValue?: string;
  targetValue?: string;
  severity: 'error' | 'warning' | 'info';
}

export interface AIAnalysisResult {
  summary: string;
  severity: 'critical' | 'major' | 'minor' | 'cosmetic';
  changes: { description: string; category: string; impact: string }[];
  recommendation: string;
}

export interface ReportSummary {
  totalUrls: number;
  compared: number;
  passed: number;
  failed: number;
  errors: number;
  startTime: string;
  endTime: string;
  duration: number;
}

export function getDB(reportsDir: string): Database.Database {
  const dbPath = path.join(reportsDir, 'comparison.db');
  
  if (!dbCache.has(dbPath)) {
    dbCache.set(dbPath, new Database(dbPath, { readonly: true }));
  }
  
  return dbCache.get(dbPath)!;
}

export function getAllComparisons(reportsDir: string): ComparisonResult[] {
  const database = getDB(reportsDir);
  const rows = database.prepare('SELECT * FROM comparisons ORDER BY timestamp DESC').all() as any[];
  return rows.map(rowToComparison);
}

export function getComparison(reportsDir: string, id: string): ComparisonResult | null {
  const database = getDB(reportsDir);
  const row = database.prepare('SELECT * FROM comparisons WHERE id = ?').get(id) as any;
  if (!row) return null;
  return rowToComparison(row);
}

export function getSummary(reportsDir: string): ReportSummary {
  const database = getDB(reportsDir);
  const stats = database.prepare(`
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

function rowToComparison(row: any): ComparisonResult {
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
