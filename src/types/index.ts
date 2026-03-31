export interface ComparisonConfig {
  sourceUrl: string;
  targetUrl: string;
  concurrency: number;
  viewports: Viewport[];
  outputDir: string;
  visualThreshold: number;
  enableAI: boolean;
  openRouterApiKey?: string;
  authConfig?: AuthConfig;
}

export interface Viewport {
  name: string;
  width: number;
  height: number;
}

export interface AuthConfig {
  type: 'basic' | 'cookie' | 'header';
  credentials: Record<string, string>;
}

export interface DiscoveredUrl {
  path: string;
  sourceUrl: string;
  targetUrl: string;
  lastModified?: string;
  priority?: number;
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
  htmlDiff: {
    added: number;
    removed: number;
    changed: number;
  };
  textDiff: {
    similarity: number;
    addedWords: number;
    removedWords: number;
  };
  links: {
    source: string[];
    target: string[];
    broken: string[];
    added: string[];
    removed: string[];
  };
  images: {
    source: string[];
    target: string[];
    missing: string[];
    added: string[];
  };
}

export interface PerformanceResult {
  source: PerformanceMetrics;
  target: PerformanceMetrics;
  comparison: {
    loadTimeDiff: number;
    lcpDiff: number;
    clsDiff: number;
    ttfbDiff: number;
  };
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
  changes: AIChange[];
  recommendation: string;
}

export interface AIChange {
  description: string;
  category: 'layout' | 'content' | 'style' | 'functionality';
  impact: 'high' | 'medium' | 'low';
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

export const DEFAULT_VIEWPORTS: Viewport[] = [
  { name: 'desktop', width: 1920, height: 1080 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 375, height: 667 },
];

export const DEFAULT_CONFIG: Partial<ComparisonConfig> = {
  concurrency: 10,
  viewports: [DEFAULT_VIEWPORTS[0]],
  visualThreshold: 0.1,
  enableAI: false,
  outputDir: './reports',
};
