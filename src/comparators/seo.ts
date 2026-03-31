import { request, Agent } from 'undici';
import * as cheerio from 'cheerio';
import { SEOResult, SEOData, SEOIssue } from '../types/index.js';

const insecureAgent = new Agent({
  connect: { rejectUnauthorized: false },
});

export async function compareSEO(
  sourceUrl: string,
  targetUrl: string
): Promise<SEOResult> {
  const [sourceHtml, targetHtml] = await Promise.all([
    fetchHtml(sourceUrl),
    fetchHtml(targetUrl),
  ]);

  const source = extractSEOData(cheerio.load(sourceHtml), sourceUrl);
  const target = extractSEOData(cheerio.load(targetHtml), targetUrl);

  const issues = detectSEOIssues(source, target);

  return {
    source,
    target,
    issues,
  };
}

async function fetchHtml(url: string): Promise<string> {
  const response = await request(url, {
    headers: {
      'User-Agent': 'WebCopyCompare/1.0',
      'Accept': 'text/html,application/xhtml+xml',
    },
    dispatcher: insecureAgent,
  });

  if (response.statusCode !== 200) {
    throw new Error(`Failed to fetch ${url}: ${response.statusCode}`);
  }

  return await response.body.text();
}

function extractSEOData($: cheerio.CheerioAPI, url: string): SEOData {
  // Title
  const title = $('title').text().trim();

  // Meta description
  const description = $('meta[name="description"]').attr('content') || '';

  // Canonical URL
  const canonical = $('link[rel="canonical"]').attr('href') || '';

  // Robots meta
  const robots = $('meta[name="robots"]').attr('content') || '';

  // Open Graph tags
  const ogTags: Record<string, string> = {};
  $('meta[property^="og:"]').each((_, el) => {
    const property = $(el).attr('property');
    const content = $(el).attr('content');
    if (property && content) {
      ogTags[property] = content;
    }
  });

  // Twitter tags
  const twitterTags: Record<string, string> = {};
  $('meta[name^="twitter:"]').each((_, el) => {
    const name = $(el).attr('name');
    const content = $(el).attr('content');
    if (name && content) {
      twitterTags[name] = content;
    }
  });

  // H1 tags
  const h1: string[] = [];
  $('h1').each((_, el) => {
    const text = $(el).text().trim();
    if (text) {
      h1.push(text);
    }
  });

  // Structured data (JSON-LD)
  const structuredData: object[] = [];
  $('script[type="application/ld+json"]').each((_, el) => {
    try {
      const json = JSON.parse($(el).html() || '');
      structuredData.push(json);
    } catch {
      // Invalid JSON, skip
    }
  });

  return {
    title,
    description,
    canonical,
    robots,
    ogTags,
    twitterTags,
    h1,
    structuredData,
  };
}

function detectSEOIssues(source: SEOData, target: SEOData): SEOIssue[] {
  const issues: SEOIssue[] = [];

  // Check title
  if (!target.title) {
    issues.push({
      type: 'missing',
      field: 'title',
      sourceValue: source.title,
      severity: 'error',
    });
  } else if (source.title !== target.title) {
    issues.push({
      type: 'changed',
      field: 'title',
      sourceValue: source.title,
      targetValue: target.title,
      severity: 'warning',
    });
  }

  // Check description
  if (!target.description && source.description) {
    issues.push({
      type: 'missing',
      field: 'description',
      sourceValue: source.description,
      severity: 'error',
    });
  } else if (source.description !== target.description) {
    issues.push({
      type: 'changed',
      field: 'description',
      sourceValue: source.description,
      targetValue: target.description,
      severity: 'warning',
    });
  }

  // Check canonical
  if (!target.canonical && source.canonical) {
    issues.push({
      type: 'missing',
      field: 'canonical',
      sourceValue: source.canonical,
      severity: 'warning',
    });
  }

  // Check H1
  if (target.h1.length === 0 && source.h1.length > 0) {
    issues.push({
      type: 'missing',
      field: 'h1',
      sourceValue: source.h1.join(', '),
      severity: 'error',
    });
  } else if (target.h1.length > 1) {
    issues.push({
      type: 'invalid',
      field: 'h1',
      targetValue: `Multiple H1 tags (${target.h1.length})`,
      severity: 'warning',
    });
  }

  // Check OG tags
  const requiredOgTags = ['og:title', 'og:description', 'og:image', 'og:url'];
  for (const tag of requiredOgTags) {
    if (source.ogTags[tag] && !target.ogTags[tag]) {
      issues.push({
        type: 'missing',
        field: tag,
        sourceValue: source.ogTags[tag],
        severity: 'warning',
      });
    } else if (source.ogTags[tag] !== target.ogTags[tag]) {
      issues.push({
        type: 'changed',
        field: tag,
        sourceValue: source.ogTags[tag],
        targetValue: target.ogTags[tag],
        severity: 'info',
      });
    }
  }

  // Check Twitter tags
  const requiredTwitterTags = ['twitter:card', 'twitter:title', 'twitter:description'];
  for (const tag of requiredTwitterTags) {
    if (source.twitterTags[tag] && !target.twitterTags[tag]) {
      issues.push({
        type: 'missing',
        field: tag,
        sourceValue: source.twitterTags[tag],
        severity: 'warning',
      });
    }
  }

  // Check structured data
  if (source.structuredData.length > 0 && target.structuredData.length === 0) {
    issues.push({
      type: 'missing',
      field: 'structuredData',
      sourceValue: `${source.structuredData.length} schema(s)`,
      severity: 'warning',
    });
  }

  // Check robots
  if (target.robots.includes('noindex') && !source.robots.includes('noindex')) {
    issues.push({
      type: 'changed',
      field: 'robots',
      sourceValue: source.robots || 'index',
      targetValue: target.robots,
      severity: 'error',
    });
  }

  return issues;
}
