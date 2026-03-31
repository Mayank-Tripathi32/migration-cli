import { chromium } from 'playwright';
import { PerformanceResult, PerformanceMetrics } from '../types/index.js';

export async function comparePerformance(
  sourceUrl: string,
  targetUrl: string
): Promise<PerformanceResult> {
  const [sourceMetrics, targetMetrics] = await Promise.all([
    measurePerformance(sourceUrl),
    measurePerformance(targetUrl),
  ]);

  return {
    source: sourceMetrics,
    target: targetMetrics,
    comparison: {
      loadTimeDiff: targetMetrics.loadTime - sourceMetrics.loadTime,
      lcpDiff: targetMetrics.lcp - sourceMetrics.lcp,
      clsDiff: targetMetrics.cls - sourceMetrics.cls,
      ttfbDiff: targetMetrics.ttfb - sourceMetrics.ttfb,
    },
  };
}

async function measurePerformance(url: string): Promise<PerformanceMetrics> {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  // Enable performance tracking
  await page.coverage.startJSCoverage();

  const startTime = Date.now();

  try {
    // Navigate and wait for load
    const response = await page.goto(url, {
      waitUntil: 'networkidle',
      timeout: 60000,
    });

    const loadTime = Date.now() - startTime;

    // Get TTFB using Performance API in the page
    const ttfb = await page.evaluate(() => {
      const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
      return nav?.responseStart || 0;
    });

    // Get Core Web Vitals using Performance Observer
    const metrics = await page.evaluate(() => {
      return new Promise<{
        lcp: number;
        cls: number;
        fcp: number;
      }>((resolve) => {
        let lcp = 0;
        let cls = 0;
        let fcp = 0;

        // Observe LCP
        const lcpObserver = new PerformanceObserver((list) => {
          const entries = list.getEntries();
          const lastEntry = entries[entries.length - 1];
          lcp = lastEntry.startTime;
        });

        // Observe CLS
        const clsObserver = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (!(entry as any).hadRecentInput) {
              cls += (entry as any).value;
            }
          }
        });

        // Observe FCP
        const fcpObserver = new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            if (entry.name === 'first-contentful-paint') {
              fcp = entry.startTime;
            }
          }
        });

        try {
          lcpObserver.observe({ type: 'largest-contentful-paint', buffered: true });
        } catch {}

        try {
          clsObserver.observe({ type: 'layout-shift', buffered: true });
        } catch {}

        try {
          fcpObserver.observe({ type: 'paint', buffered: true });
        } catch {}

        // Give time for metrics to be collected
        setTimeout(() => {
          lcpObserver.disconnect();
          clsObserver.disconnect();
          fcpObserver.disconnect();
          resolve({ lcp, cls, fcp });
        }, 3000);
      });
    });

    // Calculate speed index approximation
    const speedIndex = (metrics.fcp + metrics.lcp) / 2;

    // TBT estimation (simplified)
    const tbt = Math.max(0, metrics.lcp - metrics.fcp - 200);

    return {
      loadTime,
      ttfb,
      lcp: metrics.lcp,
      cls: metrics.cls,
      fcp: metrics.fcp,
      tbt,
      speedIndex,
    };
  } finally {
    await browser.close();
  }
}

export function formatPerformanceComparison(result: PerformanceResult): string {
  const lines: string[] = [];

  lines.push('Performance Comparison:');
  lines.push('');
  lines.push('| Metric      | Source    | Target    | Diff      |');
  lines.push('|-------------|-----------|-----------|-----------|');

  const formatMs = (ms: number) => `${ms.toFixed(0)}ms`;
  const formatDiff = (diff: number) => {
    const sign = diff > 0 ? '+' : '';
    const color = diff > 0 ? '🔴' : diff < 0 ? '🟢' : '⚪';
    return `${color} ${sign}${diff.toFixed(0)}ms`;
  };

  lines.push(`| Load Time   | ${formatMs(result.source.loadTime).padEnd(9)} | ${formatMs(result.target.loadTime).padEnd(9)} | ${formatDiff(result.comparison.loadTimeDiff)} |`);
  lines.push(`| TTFB        | ${formatMs(result.source.ttfb).padEnd(9)} | ${formatMs(result.target.ttfb).padEnd(9)} | ${formatDiff(result.comparison.ttfbDiff)} |`);
  lines.push(`| LCP         | ${formatMs(result.source.lcp).padEnd(9)} | ${formatMs(result.target.lcp).padEnd(9)} | ${formatDiff(result.comparison.lcpDiff)} |`);
  lines.push(`| FCP         | ${formatMs(result.source.fcp).padEnd(9)} | ${formatMs(result.target.fcp).padEnd(9)} | ${formatDiff(result.target.fcp - result.source.fcp)} |`);
  lines.push(`| CLS         | ${result.source.cls.toFixed(3).padEnd(9)} | ${result.target.cls.toFixed(3).padEnd(9)} | ${(result.comparison.clsDiff > 0 ? '+' : '') + result.comparison.clsDiff.toFixed(3)} |`);

  return lines.join('\n');
}
