import { request, Agent } from 'undici';
import sax from 'sax';
import { DiscoveredUrl } from '../types/index.js';

// Create agent that ignores SSL certificate errors
const insecureAgent = new Agent({
  connect: {
    rejectUnauthorized: false,
  },
});

interface SitemapEntry {
  loc: string;
  lastmod?: string;
  priority?: number;
}

export async function discoverUrls(
  sourceBaseUrl: string,
  targetBaseUrl: string,
  useTargetSitemap: boolean = false
): Promise<DiscoveredUrl[]> {
  const sourceBase = normalizeUrl(sourceBaseUrl);
  const targetBase = normalizeUrl(targetBaseUrl);

  // Determine which base to use for sitemap discovery
  const sitemapBase = useTargetSitemap ? targetBase : sourceBase;

  // Try to find sitemap from robots.txt first
  let sitemapUrls = await getSitemapUrlsFromRobots(sitemapBase);
  
  // Fallback to common sitemap locations
  if (sitemapUrls.length === 0) {
    sitemapUrls = [
      `${sitemapBase}/sitemap.xml`,
      `${sitemapBase}/sitemap_index.xml`,
      `${sitemapBase}/sitemap/sitemap.xml`,
    ];
  }

  const allEntries: SitemapEntry[] = [];
  const processedSitemaps = new Set<string>();

  for (const sitemapUrl of sitemapUrls) {
    await processSitemap(sitemapUrl, allEntries, processedSitemaps);
  }

  // If no URLs found from source, automatically try target sitemap
  if (allEntries.length === 0 && !useTargetSitemap) {
    console.log('  No sitemap found on source, trying target sitemap...');
    return discoverUrls(sourceBaseUrl, targetBaseUrl, true);
  }

  // Convert to DiscoveredUrl format
  // If using target sitemap, we need to map URLs back to source
  return allEntries.map(entry => {
    const path = extractPath(entry.loc, sitemapBase);
    return {
      path,
      sourceUrl: `${sourceBase}${path}`,
      targetUrl: `${targetBase}${path}`,
      lastModified: entry.lastmod,
      priority: entry.priority,
    };
  });
}

async function getSitemapUrlsFromRobots(baseUrl: string): Promise<string[]> {
  try {
    const response = await request(`${baseUrl}/robots.txt`, {
      headers: { 'User-Agent': 'WebCopyCompare/1.0' },
      dispatcher: insecureAgent,
    });

    if (response.statusCode !== 200) return [];

    const text = await response.body.text();
    const sitemapUrls: string[] = [];

    for (const line of text.split('\n')) {
      const match = line.match(/^Sitemap:\s*(.+)$/i);
      if (match) {
        sitemapUrls.push(match[1].trim());
      }
    }

    return sitemapUrls;
  } catch {
    return [];
  }
}

async function processSitemap(
  url: string,
  entries: SitemapEntry[],
  processed: Set<string>
): Promise<void> {
  if (processed.has(url)) return;
  processed.add(url);

  try {
    const response = await request(url, {
      headers: { 'User-Agent': 'WebCopyCompare/1.0' },
      dispatcher: insecureAgent,
    });

    if (response.statusCode !== 200) return;

    const xml = await response.body.text();
    const result = await parseSitemap(xml);

    // If it's a sitemap index, recursively process nested sitemaps
    if (result.sitemapIndex) {
      for (const nestedUrl of result.sitemapUrls) {
        await processSitemap(nestedUrl, entries, processed);
      }
    } else {
      entries.push(...result.entries);
    }
  } catch (error) {
    console.warn(`Failed to process sitemap: ${url}`, error);
  }
}

interface SitemapParseResult {
  sitemapIndex: boolean;
  sitemapUrls: string[];
  entries: SitemapEntry[];
}

function parseSitemap(xml: string): Promise<SitemapParseResult> {
  return new Promise((resolve, reject) => {
    const parser = sax.parser(true, { trim: true });
    const result: SitemapParseResult = {
      sitemapIndex: false,
      sitemapUrls: [],
      entries: [],
    };

    let currentEntry: Partial<SitemapEntry> = {};
    let currentTag = '';
    let inSitemapIndex = false;
    let inUrlSet = false;

    parser.onopentag = (node) => {
      currentTag = node.name;
      if (node.name === 'sitemapindex') {
        inSitemapIndex = true;
        result.sitemapIndex = true;
      } else if (node.name === 'urlset') {
        inUrlSet = true;
      } else if (node.name === 'url' || node.name === 'sitemap') {
        currentEntry = {};
      }
    };

    parser.ontext = (text) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      if (currentTag === 'loc') {
        currentEntry.loc = trimmed;
      } else if (currentTag === 'lastmod') {
        currentEntry.lastmod = trimmed;
      } else if (currentTag === 'priority') {
        currentEntry.priority = parseFloat(trimmed);
      }
    };

    parser.onclosetag = (tagName) => {
      if (tagName === 'url' && currentEntry.loc) {
        result.entries.push(currentEntry as SitemapEntry);
      } else if (tagName === 'sitemap' && currentEntry.loc) {
        result.sitemapUrls.push(currentEntry.loc);
      }
      currentTag = '';
    };

    parser.onend = () => resolve(result);
    parser.onerror = (err) => reject(err);

    parser.write(xml).close();
  });
}

function normalizeUrl(url: string): string {
  return url.replace(/\/+$/, '');
}

function extractPath(fullUrl: string, baseUrl: string): string {
  try {
    const url = new URL(fullUrl);
    return url.pathname + url.search;
  } catch {
    return fullUrl.replace(baseUrl, '') || '/';
  }
}

export async function crawlUrls(
  sourceBaseUrl: string,
  targetBaseUrl: string,
  maxUrls: number = 1000
): Promise<DiscoveredUrl[]> {
  const sourceBase = normalizeUrl(sourceBaseUrl);
  const targetBase = normalizeUrl(targetBaseUrl);
  const visited = new Set<string>();
  const toVisit: string[] = [sourceBase];
  const discovered: DiscoveredUrl[] = [];

  while (toVisit.length > 0 && discovered.length < maxUrls) {
    const url = toVisit.shift()!;
    if (visited.has(url)) continue;
    visited.add(url);

    try {
      const response = await request(url, {
        headers: { 'User-Agent': 'WebCopyCompare/1.0' },
        dispatcher: insecureAgent,
      });

      if (response.statusCode !== 200) continue;

      const contentType = response.headers['content-type'] || '';
      if (!contentType.includes('text/html')) continue;

      const html = await response.body.text();
      const path = extractPath(url, sourceBase);

      discovered.push({
        path,
        sourceUrl: url,
        targetUrl: `${targetBase}${path}`,
      });

      // Extract links from HTML
      const linkRegex = /href=["']([^"']+)["']/g;
      let match;
      while ((match = linkRegex.exec(html)) !== null) {
        const href = match[1];
        const absoluteUrl = resolveUrl(href, url, sourceBase);
        if (absoluteUrl && absoluteUrl.startsWith(sourceBase) && !visited.has(absoluteUrl)) {
          toVisit.push(absoluteUrl);
        }
      }
    } catch {
      // Skip failed URLs
    }
  }

  return discovered;
}

function resolveUrl(href: string, currentUrl: string, baseUrl: string): string | null {
  try {
    // Skip non-http links
    if (href.startsWith('mailto:') || href.startsWith('tel:') || href.startsWith('javascript:') || href.startsWith('#')) {
      return null;
    }

    const resolved = new URL(href, currentUrl);
    
    // Only include URLs from the same domain
    const baseUrlObj = new URL(baseUrl);
    if (resolved.hostname !== baseUrlObj.hostname) {
      return null;
    }

    // Remove hash and normalize
    resolved.hash = '';
    return resolved.href;
  } catch {
    return null;
  }
}
