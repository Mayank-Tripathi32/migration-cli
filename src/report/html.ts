import fs from 'fs/promises';
import path from 'path';
import { ComparisonResult, ReportSummary } from '../types/index.js';

export async function generateHtmlReport(
  results: ComparisonResult[],
  summary: ReportSummary,
  outputPath: string
): Promise<void> {
  // Convert absolute paths to relative paths from the report location
  const reportDir = path.dirname(outputPath);
  const processedResults = results.map(r => ({
    ...r,
    visual: r.visual ? {
      ...r.visual,
      screenshots: {
        source: makeRelativePath(r.visual.screenshots.source, reportDir),
        target: makeRelativePath(r.visual.screenshots.target, reportDir),
        diff: makeRelativePath(r.visual.screenshots.diff, reportDir),
      }
    } : null,
  }));
  
  const html = buildHtmlReport(processedResults, summary);
  await fs.writeFile(outputPath, html, 'utf-8');
}

function makeRelativePath(filePath: string, fromDir: string): string {
  // Resolve the path first (handles both relative and absolute)
  const resolvedPath = path.resolve(filePath);
  const resolvedFromDir = path.resolve(fromDir);
  return path.relative(resolvedFromDir, resolvedPath);
}

function buildHtmlReport(results: ComparisonResult[], summary: ReportSummary): string {
  const passedCount = results.filter(r => r.visual?.passed).length;
  const failedCount = results.filter(r => r.visual && !r.visual.passed).length;
  const errorCount = results.filter(r => r.status === 'error').length;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Migration Check Report</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background: #f5f5f5; color: #333; }
    .container { max-width: 1400px; margin: 0 auto; padding: 20px; }
    header { background: #1a1a2e; color: white; padding: 30px 20px; margin-bottom: 30px; border-radius: 12px; }
    h1 { font-size: 2rem; margin-bottom: 10px; }
    .summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 20px; margin-top: 20px; }
    .stat { background: rgba(255,255,255,0.1); padding: 15px; border-radius: 8px; text-align: center; }
    .stat-value { font-size: 2rem; font-weight: bold; }
    .stat-label { font-size: 0.85rem; opacity: 0.8; margin-top: 5px; }
    .passed { color: #4ade80; }
    .failed { color: #f87171; }
    .error { color: #fbbf24; }
    .results { display: flex; flex-direction: column; gap: 20px; }
    .result-card { background: white; border-radius: 12px; overflow: hidden; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
    .result-header { padding: 15px 20px; border-bottom: 1px solid #eee; display: flex; justify-content: space-between; align-items: center; }
    .result-url { font-weight: 600; word-break: break-all; }
    .result-status { padding: 4px 12px; border-radius: 20px; font-size: 0.8rem; font-weight: 600; }
    .status-passed { background: #dcfce7; color: #166534; }
    .status-failed { background: #fee2e2; color: #991b1b; }
    .status-error { background: #fef3c7; color: #92400e; }
    .result-body { padding: 20px; }
    .screenshots { display: grid; grid-template-columns: repeat(3, 1fr); gap: 15px; }
    .screenshot { text-align: center; }
    .screenshot img { max-width: 100%; height: auto; border: 1px solid #ddd; border-radius: 8px; cursor: pointer; transition: transform 0.2s; }
    .screenshot img:hover { transform: scale(1.02); }
    .screenshot-label { font-size: 0.85rem; color: #666; margin-top: 8px; }
    .metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 15px; margin-top: 20px; }
    .metric { background: #f8f9fa; padding: 12px; border-radius: 8px; }
    .metric-label { font-size: 0.8rem; color: #666; }
    .metric-value { font-size: 1.1rem; font-weight: 600; margin-top: 4px; }
    .seo-issues { margin-top: 20px; }
    .seo-issue { padding: 10px; border-left: 3px solid; margin-bottom: 8px; background: #f8f9fa; }
    .seo-error { border-color: #ef4444; }
    .seo-warning { border-color: #f59e0b; }
    .seo-info { border-color: #3b82f6; }
    .filters { margin-bottom: 20px; display: flex; gap: 10px; }
    .filter-btn { padding: 8px 16px; border: 1px solid #ddd; background: white; border-radius: 6px; cursor: pointer; transition: all 0.2s; }
    .filter-btn:hover, .filter-btn.active { background: #1a1a2e; color: white; border-color: #1a1a2e; }
    .modal { display: none; position: fixed; top: 0; left: 0; width: 100%; height: 100%; background: rgba(0,0,0,0.9); z-index: 1000; justify-content: center; align-items: center; }
    .modal.active { display: flex; }
    .modal img { max-width: 95%; max-height: 95%; object-fit: contain; }
    .modal-close { position: absolute; top: 20px; right: 30px; color: white; font-size: 30px; cursor: pointer; }
  </style>
</head>
<body>
  <div class="container">
    <header>
      <h1>Migration Check Report</h1>
      <p>Generated: ${new Date().toLocaleString()}</p>
      <div class="summary">
        <div class="stat">
          <div class="stat-value">${summary.totalUrls}</div>
          <div class="stat-label">Total URLs</div>
        </div>
        <div class="stat">
          <div class="stat-value passed">${passedCount}</div>
          <div class="stat-label">Passed</div>
        </div>
        <div class="stat">
          <div class="stat-value failed">${failedCount}</div>
          <div class="stat-label">Failed</div>
        </div>
        <div class="stat">
          <div class="stat-value error">${errorCount}</div>
          <div class="stat-label">Errors</div>
        </div>
        <div class="stat">
          <div class="stat-value">${formatDuration(summary.duration)}</div>
          <div class="stat-label">Duration</div>
        </div>
      </div>
    </header>

    <div class="filters">
      <button class="filter-btn active" onclick="filterResults('all')">All</button>
      <button class="filter-btn" onclick="filterResults('passed')">Passed</button>
      <button class="filter-btn" onclick="filterResults('failed')">Failed</button>
      <button class="filter-btn" onclick="filterResults('error')">Errors</button>
    </div>

    <div class="results">
      ${results.map(r => renderResultCard(r)).join('\n')}
    </div>
  </div>

  <div class="modal" id="imageModal" onclick="closeModal()">
    <span class="modal-close">&times;</span>
    <img id="modalImage" src="" alt="Full size">
  </div>

  <script>
    function filterResults(filter) {
      document.querySelectorAll('.filter-btn').forEach(btn => btn.classList.remove('active'));
      event.target.classList.add('active');
      
      document.querySelectorAll('.result-card').forEach(card => {
        const status = card.dataset.status;
        if (filter === 'all' || status === filter) {
          card.style.display = 'block';
        } else {
          card.style.display = 'none';
        }
      });
    }

    function openModal(src) {
      document.getElementById('modalImage').src = src;
      document.getElementById('imageModal').classList.add('active');
    }

    function closeModal() {
      document.getElementById('imageModal').classList.remove('active');
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') closeModal();
    });
  </script>
</body>
</html>`;
}

function renderResultCard(result: ComparisonResult): string {
  const statusClass = result.status === 'error' ? 'error' : 
    (result.visual?.passed ? 'passed' : 'failed');
  const statusText = result.status === 'error' ? 'Error' :
    (result.visual?.passed ? 'Passed' : 'Failed');

  let screenshotsHtml = '';
  if (result.visual?.screenshots) {
    screenshotsHtml = `
      <div class="screenshots">
        <div class="screenshot">
          <img src="${result.visual.screenshots.source}" alt="Source" onclick="openModal(this.src)">
          <div class="screenshot-label">Source</div>
        </div>
        <div class="screenshot">
          <img src="${result.visual.screenshots.target}" alt="Target" onclick="openModal(this.src)">
          <div class="screenshot-label">Target</div>
        </div>
        <div class="screenshot">
          <img src="${result.visual.screenshots.diff}" alt="Diff" onclick="openModal(this.src)">
          <div class="screenshot-label">Diff (${result.visual.diffPercentage.toFixed(2)}%)</div>
        </div>
      </div>
    `;
  }

  let metricsHtml = '';
  if (result.content || result.performance) {
    metricsHtml = '<div class="metrics">';
    
    if (result.content) {
      metricsHtml += `
        <div class="metric">
          <div class="metric-label">Content Similarity</div>
          <div class="metric-value">${(result.content.textDiff.similarity * 100).toFixed(1)}%</div>
        </div>
        <div class="metric">
          <div class="metric-label">Links Changed</div>
          <div class="metric-value">+${result.content.links.added.length} / -${result.content.links.removed.length}</div>
        </div>
      `;
    }
    
    if (result.performance) {
      metricsHtml += `
        <div class="metric">
          <div class="metric-label">Load Time Diff</div>
          <div class="metric-value">${result.performance.comparison.loadTimeDiff > 0 ? '+' : ''}${result.performance.comparison.loadTimeDiff}ms</div>
        </div>
        <div class="metric">
          <div class="metric-label">LCP Diff</div>
          <div class="metric-value">${result.performance.comparison.lcpDiff > 0 ? '+' : ''}${result.performance.comparison.lcpDiff.toFixed(0)}ms</div>
        </div>
      `;
    }
    
    metricsHtml += '</div>';
  }

  let seoHtml = '';
  if (result.seo?.issues && result.seo.issues.length > 0) {
    seoHtml = `
      <div class="seo-issues">
        <h4>SEO Issues</h4>
        ${result.seo.issues.map(issue => `
          <div class="seo-issue seo-${issue.severity}">
            <strong>${issue.field}</strong>: ${issue.type}
            ${issue.sourceValue ? `<br>Source: ${issue.sourceValue}` : ''}
            ${issue.targetValue ? `<br>Target: ${issue.targetValue}` : ''}
          </div>
        `).join('')}
      </div>
    `;
  }

  return `
    <div class="result-card" data-status="${statusClass}">
      <div class="result-header">
        <span class="result-url">${result.path}</span>
        <span class="result-status status-${statusClass}">${statusText}</span>
      </div>
      <div class="result-body">
        ${result.error ? `<p style="color: #ef4444;">Error: ${result.error}</p>` : ''}
        ${screenshotsHtml}
        ${metricsHtml}
        ${seoHtml}
        ${result.ai ? `<div class="ai-summary"><strong>AI Analysis:</strong> ${result.ai.summary}</div>` : ''}
      </div>
    </div>
  `;
}

function formatDuration(ms: number): string {
  const seconds = Math.floor(ms / 1000);
  const minutes = Math.floor(seconds / 60);
  const hours = Math.floor(minutes / 60);

  if (hours > 0) {
    return `${hours}h ${minutes % 60}m`;
  } else if (minutes > 0) {
    return `${minutes}m ${seconds % 60}s`;
  } else {
    return `${seconds}s`;
  }
}
