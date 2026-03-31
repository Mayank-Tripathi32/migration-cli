#!/usr/bin/env node

import { Command } from 'commander';
import { runComparison } from '../core/compare.js';
import chalk from 'chalk';

const program = new Command();

program
  .name('wcc')
  .description('Migration Check - Compare websites and detect migration differences')
  .version('1.0.0');

program
  .command('compare')
  .description('Compare two websites')
  .requiredOption('-s, --source <url>', 'Source website URL')
  .requiredOption('-t, --target <url>', 'Target website URL')
  .option('-c, --concurrency <number>', 'Number of concurrent comparisons', '5')
  .option('-v, --viewports <viewports...>', 'Viewports to test (desktop, tablet, mobile, or WIDTHxHEIGHT)')
  .option('-o, --output <dir>', 'Output directory for reports', './reports')
  .option('--threshold <number>', 'Visual diff threshold percentage (default: 0.1)', '0.1')
  .option('--timeout <number>', 'Page load timeout in ms (default: 60000)', '60000')
  .option('--wait <number>', 'Wait time after page load in ms (default: 3000)', '3000')
  .option('--ai', 'Enable AI analysis for failed visual tests')
  .option('--ai-key <key>', 'OpenRouter API key for AI analysis')
  .option('--skip-visual', 'Skip visual comparison')
  .option('--skip-content', 'Skip content comparison')
  .option('--skip-performance', 'Skip performance comparison')
  .option('--skip-seo', 'Skip SEO comparison')
  .option('--skip-existing', 'Skip URLs that have already been compared')
  .option('--crawl', 'Crawl website instead of using sitemap')
  .option('--max-urls <number>', 'Maximum URLs to compare', '1000')
  .option('--fast', 'Fast mode - reduce waits and skip scrolling')
  .action(async (options) => {
    console.log(chalk.bold.blue('\n🔍 Migration Check\n'));
    console.log(`Source: ${chalk.cyan(options.source)}`);
    console.log(`Target: ${chalk.cyan(options.target)}`);
    if (options.skipExisting) console.log(chalk.gray('Mode: Skip existing comparisons'));
    if (options.fast) console.log(chalk.gray('Mode: Fast (reduced waits)'));
    console.log('');

    try {
      await runComparison({
        source: options.source,
        target: options.target,
        concurrency: parseInt(options.concurrency),
        viewports: options.viewports,
        output: options.output,
        threshold: parseFloat(options.threshold),
        timeout: parseInt(options.timeout),
        waitAfterLoad: parseInt(options.wait),
        ai: options.ai,
        aiKey: options.aiKey || process.env.OPENROUTER_API_KEY,
        skipVisual: options.skipVisual,
        skipContent: options.skipContent,
        skipPerformance: options.skipPerformance,
        skipSeo: options.skipSeo,
        skipExisting: options.skipExisting,
        crawl: options.crawl,
        maxUrls: parseInt(options.maxUrls),
        fast: options.fast,
      });
    } catch (error) {
      console.error(chalk.red('\nError:'), error instanceof Error ? error.message : error);
      process.exit(1);
    }
  });

program
  .command('serve')
  .description('Start web dashboard to view reports')
  .option('-p, --port <number>', 'Port to run the dashboard', '3000')
  .option('-d, --dir <dir>', 'Reports directory', './reports')
  .action(async (options) => {
    console.log(chalk.bold.blue('\n📊 Migration Check Dashboard\n'));
    console.log(`Starting dashboard on port ${chalk.cyan(options.port)}...`);
    console.log(`Reports directory: ${chalk.cyan(options.dir)}`);
    console.log('');
    
    const path = await import('path');
    const { spawn } = await import('child_process');
    const fs = await import('fs/promises');
    
    const dashboardDir = path.join(path.dirname(new URL(import.meta.url).pathname), '..', '..', 'dashboard');
    const reportsDir = path.resolve(options.dir);
    
    // Check if dashboard exists
    try {
      await fs.access(dashboardDir);
    } catch {
      console.log(chalk.yellow('Dashboard not found. Opening HTML report instead:'));
      console.log(chalk.cyan(`  ${options.dir}/report.html`));
      return;
    }
    
    // Start Next.js dashboard
    const child = spawn('npm', ['run', 'dev', '--', '-p', options.port], {
      cwd: dashboardDir,
      env: { ...process.env, REPORTS_DIR: reportsDir },
      stdio: 'inherit',
    });
    
    console.log(chalk.green(`\nDashboard starting at http://localhost:${options.port}`));
    console.log(chalk.gray('Press Ctrl+C to stop\n'));
    
    child.on('error', (err) => {
      console.error(chalk.red('Failed to start dashboard:'), err.message);
      console.log(chalk.yellow('\nFalling back to HTML report:'));
      console.log(chalk.cyan(`  ${options.dir}/report.html`));
    });
  });

program
  .command('report')
  .description('Generate a report from existing comparison data')
  .option('-d, --dir <dir>', 'Reports directory', './reports')
  .option('-f, --format <format>', 'Output format (html, json)', 'html')
  .option('-o, --output <file>', 'Output file path')
  .action(async (options) => {
    console.log(chalk.bold.blue('\n📄 Generating Report\n'));
    console.log(`Directory: ${chalk.cyan(options.dir)}`);
    console.log(`Format: ${chalk.cyan(options.format)}`);
    
    const { createDB } = await import('../db/index.js');
    const { generateHtmlReport } = await import('../report/html.js');
    const path = await import('path');
    
    const db = createDB(options.dir);
    const results = db.getAllComparisons();
    const summary = db.getSummary();
    
    if (results.length === 0) {
      console.log(chalk.yellow('\nNo comparison results found.'));
      return;
    }

    const outputPath = options.output || path.join(options.dir, `report.${options.format}`);
    
    if (options.format === 'html') {
      await generateHtmlReport(results, summary, outputPath);
    } else if (options.format === 'json') {
      const fs = await import('fs/promises');
      await fs.writeFile(outputPath, JSON.stringify({ summary, results }, null, 2));
    }

    console.log(chalk.green(`\nReport generated: ${outputPath}`));
    db.close();
  });

program.parse();
