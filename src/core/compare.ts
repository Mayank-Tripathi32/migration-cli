import pLimit from 'p-limit';
import { randomUUID } from 'crypto';
import ora from 'ora';
import chalk from 'chalk';
import {
  ComparisonConfig,
  ComparisonResult,
  DiscoveredUrl,
  DEFAULT_CONFIG,
  DEFAULT_VIEWPORTS,
} from '../types/index.js';
import { discoverUrls, crawlUrls } from '../discovery/sitemap.js';
import { compareVisual, initBrowser, closeBrowser, VisualOptions } from '../comparators/visual.js';
import { compareContent } from '../comparators/content.js';
import { compareSEO } from '../comparators/seo.js';
import { comparePerformance } from '../comparators/performance.js';
import { analyzeVisualDiff } from '../ai/openrouter.js';
import { ComparisonDB, createDB } from '../db/index.js';
import { generateHtmlReport } from '../report/html.js';
import fs from 'fs/promises';
import path from 'path';

export interface CompareOptions {
  source: string;
  target: string;
  concurrency?: number;
  viewports?: string[];
  output?: string;
  threshold?: number;
  timeout?: number;        // Page load timeout in ms
  waitAfterLoad?: number;  // Wait time after page load in ms
  ai?: boolean;
  aiKey?: string;
  skipVisual?: boolean;
  skipContent?: boolean;
  skipPerformance?: boolean;
  skipSeo?: boolean;
  skipExisting?: boolean;  // Skip already compared pages
  crawl?: boolean;
  maxUrls?: number;
  fast?: boolean;          // Fast mode - skip scroll, reduce waits
}

export async function runComparison(options: CompareOptions): Promise<void> {
  const config: ComparisonConfig = {
    sourceUrl: options.source,
    targetUrl: options.target,
    concurrency: options.concurrency || DEFAULT_CONFIG.concurrency!,
    viewports: parseViewports(options.viewports),
    outputDir: options.output || DEFAULT_CONFIG.outputDir!,
    visualThreshold: options.threshold || DEFAULT_CONFIG.visualThreshold!,
    enableAI: options.ai || false,
    openRouterApiKey: options.aiKey,
  };

  // Create output directory
  await fs.mkdir(config.outputDir, { recursive: true });

  // Initialize database
  const db = createDB(config.outputDir);

  const spinner = ora('Discovering URLs...').start();

  try {
    // Discover URLs
    let urls: DiscoveredUrl[];
    if (options.crawl) {
      urls = await crawlUrls(config.sourceUrl, config.targetUrl, options.maxUrls || 1000);
    } else {
      urls = await discoverUrls(config.sourceUrl, config.targetUrl);
    }

    if (urls.length === 0) {
      spinner.fail('No URLs discovered. Check if the source site has a sitemap.');
      return;
    }

    spinner.succeed(`Discovered ${urls.length} URLs`);
    db.saveDiscoveredUrls(urls);

    // Filter out already compared URLs if skip-existing is enabled
    if (options.skipExisting) {
      const existingPaths = db.getComparedPaths();
      const originalCount = urls.length;
      urls = urls.filter(url => !existingPaths.has(url.path));
      if (originalCount !== urls.length) {
        console.log(chalk.gray(`  Skipping ${originalCount - urls.length} already compared URLs`));
      }
      if (urls.length === 0) {
        console.log(chalk.green('\nAll URLs already compared. Use without --skip-existing to re-compare.'));
        db.close();
        return;
      }
    }

    // Initialize browser for visual comparison
    if (!options.skipVisual) {
      spinner.start('Initializing browser...');
      await initBrowser();
      spinner.succeed('Browser initialized');
    }

    // Set up concurrency limiter
    const limit = pLimit(config.concurrency);

    // Process URLs
    console.log(chalk.blue(`\nComparing ${urls.length} URLs with concurrency ${config.concurrency}...\n`));

    let completed = 0;
    const total = urls.length;

    const tasks = urls.map(url => 
      limit(async () => {
        const result = await compareUrl(url, config, options);
        db.saveComparison(result);
        completed++;
        
        const status = result.status === 'error' ? chalk.red('✗') :
          (result.visual?.passed !== false ? chalk.green('✓') : chalk.yellow('!'));
        
        console.log(`${status} [${completed}/${total}] ${url.path}`);
        
        return result;
      })
    );

    const results = await Promise.all(tasks);

    // Close browser
    if (!options.skipVisual) {
      await closeBrowser();
    }

    // Generate summary
    const summary = db.getSummary();

    // Generate HTML report
    const reportPath = path.join(config.outputDir, 'report.html');
    await generateHtmlReport(results, summary, reportPath);

    // Print summary
    console.log('\n' + chalk.bold('Summary:'));
    console.log(`  Total URLs: ${summary.totalUrls}`);
    console.log(`  Passed: ${chalk.green(summary.passed)}`);
    console.log(`  Failed: ${chalk.red(summary.failed)}`);
    console.log(`  Errors: ${chalk.yellow(summary.errors)}`);
    console.log(`  Duration: ${formatDuration(summary.duration)}`);
    console.log(`\nReport: ${chalk.cyan(reportPath)}`);

    db.close();
  } catch (error) {
    spinner.fail('Comparison failed');
    throw error;
  }
}

async function compareUrl(
  url: DiscoveredUrl,
  config: ComparisonConfig,
  options: CompareOptions
): Promise<ComparisonResult> {
  const result: ComparisonResult = {
    id: randomUUID(),
    path: url.path,
    sourceUrl: url.sourceUrl,
    targetUrl: url.targetUrl,
    timestamp: new Date().toISOString(),
    status: 'pending',
    visual: null,
    content: null,
    performance: null,
    seo: null,
    ai: null,
  };

  try {
    // Visual comparison
    if (!options.skipVisual) {
      const visualOpts: VisualOptions = {
        threshold: config.visualThreshold,
        timeout: options.timeout || 60000,
        waitAfterLoad: options.waitAfterLoad || (options.fast ? 1000 : 3000),
        skipScroll: options.fast || false,
      };
      
      for (const viewport of config.viewports) {
        result.visual = await compareVisual(
          url.sourceUrl,
          url.targetUrl,
          viewport,
          config.outputDir,
          visualOpts
        );

        // AI analysis for failed visual tests
        if (config.enableAI && config.openRouterApiKey && !result.visual.passed) {
          result.ai = await analyzeVisualDiff(
            result.visual.screenshots.source,
            result.visual.screenshots.target,
            result.visual.screenshots.diff,
            { apiKey: config.openRouterApiKey }
          );
        }
      }
    }

    // Content comparison
    if (!options.skipContent) {
      result.content = await compareContent(url.sourceUrl, url.targetUrl);
    }

    // SEO comparison
    if (!options.skipSeo) {
      result.seo = await compareSEO(url.sourceUrl, url.targetUrl);
    }

    // Performance comparison
    if (!options.skipPerformance) {
      result.performance = await comparePerformance(url.sourceUrl, url.targetUrl);
    }

    result.status = 'success';
  } catch (error) {
    result.status = 'error';
    result.error = error instanceof Error ? error.message : String(error);
  }

  return result;
}

function parseViewports(viewportNames?: string[]): ComparisonConfig['viewports'] {
  if (!viewportNames || viewportNames.length === 0) {
    return [DEFAULT_VIEWPORTS[0]]; // Desktop by default
  }

  return viewportNames.map(name => {
    const found = DEFAULT_VIEWPORTS.find(v => v.name === name);
    if (found) return found;
    
    // Parse custom viewport: "1920x1080"
    const match = name.match(/^(\d+)x(\d+)$/);
    if (match) {
      return {
        name: `custom-${match[1]}x${match[2]}`,
        width: parseInt(match[1]),
        height: parseInt(match[2]),
      };
    }
    
    return DEFAULT_VIEWPORTS[0];
  });
}

function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);

  if (hours > 0) {
    return `${hours}h ${minutes % 60}m ${seconds % 60}s`;
  } else if (minutes > 0) {
    return `${minutes}m ${seconds % 60}s`;
  } else {
    return `${seconds}s`;
  }
}
