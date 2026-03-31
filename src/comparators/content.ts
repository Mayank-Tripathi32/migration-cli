import { request, Agent } from 'undici';
import * as cheerio from 'cheerio';
import { diffWords } from 'diff';
import { ContentResult } from '../types/index.js';

const insecureAgent = new Agent({
  connect: { rejectUnauthorized: false },
});

export async function compareContent(
  sourceUrl: string,
  targetUrl: string
): Promise<ContentResult> {
  const [sourceHtml, targetHtml] = await Promise.all([
    fetchHtml(sourceUrl),
    fetchHtml(targetUrl),
  ]);

  const source$ = cheerio.load(sourceHtml);
  const target$ = cheerio.load(targetHtml);

  // Extract and compare text content
  const sourceText = extractText(source$);
  const targetText = extractText(target$);
  const textDiff = compareText(sourceText, targetText);

  // Extract and compare links
  const sourceLinks = extractLinks(source$, sourceUrl);
  const targetLinks = extractLinks(target$, targetUrl);
  const linksDiff = compareArrays(sourceLinks, targetLinks);

  // Extract and compare images
  const sourceImages = extractImages(source$, sourceUrl);
  const targetImages = extractImages(target$, targetUrl);
  const imagesDiff = compareArrays(sourceImages, targetImages);

  // Compare HTML structure
  const htmlDiff = compareHtmlStructure(source$, target$);

  return {
    htmlDiff,
    textDiff,
    links: {
      source: sourceLinks,
      target: targetLinks,
      broken: [], // Will be populated by link checker
      added: linksDiff.added,
      removed: linksDiff.removed,
    },
    images: {
      source: sourceImages,
      target: targetImages,
      missing: imagesDiff.removed,
      added: imagesDiff.added,
    },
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

function extractText($: cheerio.CheerioAPI): string {
  // Remove script, style, and other non-content elements
  $('script, style, noscript, iframe, svg').remove();
  
  // Get text from body
  const text = $('body').text();
  
  // Normalize whitespace
  return text.replace(/\s+/g, ' ').trim();
}

function compareText(source: string, target: string): ContentResult['textDiff'] {
  const changes = diffWords(source, target);
  
  let addedWords = 0;
  let removedWords = 0;
  let totalSourceWords = source.split(/\s+/).filter(w => w.length > 0).length;

  for (const change of changes) {
    const wordCount = change.value.split(/\s+/).filter(w => w.length > 0).length;
    if (change.added) {
      addedWords += wordCount;
    } else if (change.removed) {
      removedWords += wordCount;
    }
  }

  // Calculate similarity
  const changedWords = Math.max(addedWords, removedWords);
  const similarity = totalSourceWords > 0 
    ? Math.max(0, 1 - (changedWords / totalSourceWords))
    : 1;

  return {
    similarity,
    addedWords,
    removedWords,
  };
}

function extractLinks($: cheerio.CheerioAPI, baseUrl: string): string[] {
  const links: string[] = [];
  
  $('a[href]').each((_, el) => {
    const href = $(el).attr('href');
    if (href) {
      const absoluteUrl = resolveUrl(href, baseUrl);
      if (absoluteUrl) {
        links.push(absoluteUrl);
      }
    }
  });

  return [...new Set(links)].sort();
}

function extractImages($: cheerio.CheerioAPI, baseUrl: string): string[] {
  const images: string[] = [];
  
  $('img[src]').each((_, el) => {
    const src = $(el).attr('src');
    if (src) {
      const absoluteUrl = resolveUrl(src, baseUrl);
      if (absoluteUrl) {
        images.push(absoluteUrl);
      }
    }
  });

  return [...new Set(images)].sort();
}

function resolveUrl(href: string, baseUrl: string): string | null {
  try {
    if (href.startsWith('data:') || href.startsWith('javascript:') || href.startsWith('mailto:') || href.startsWith('tel:')) {
      return null;
    }
    return new URL(href, baseUrl).href;
  } catch {
    return null;
  }
}

function compareArrays(source: string[], target: string[]): { added: string[]; removed: string[] } {
  const sourceSet = new Set(source);
  const targetSet = new Set(target);

  // Normalize URLs for comparison (remove domain for same-site links)
  const normalizeForComparison = (urls: string[], baseUrl: string): Map<string, string> => {
    const map = new Map<string, string>();
    for (const url of urls) {
      try {
        const urlObj = new URL(url);
        const path = urlObj.pathname + urlObj.search + urlObj.hash;
        map.set(path, url);
      } catch {
        map.set(url, url);
      }
    }
    return map;
  };

  const added = target.filter(url => !sourceSet.has(url));
  const removed = source.filter(url => !targetSet.has(url));

  return { added, removed };
}

function compareHtmlStructure($source: cheerio.CheerioAPI, $target: cheerio.CheerioAPI): ContentResult['htmlDiff'] {
  const sourceStructure = getStructure($source);
  const targetStructure = getStructure($target);

  let added = 0;
  let removed = 0;
  let changed = 0;

  // Compare tag counts
  const allTags = new Set([...Object.keys(sourceStructure), ...Object.keys(targetStructure)]);
  
  for (const tag of allTags) {
    const sourceCount = sourceStructure[tag] || 0;
    const targetCount = targetStructure[tag] || 0;
    
    if (sourceCount === 0 && targetCount > 0) {
      added += targetCount;
    } else if (sourceCount > 0 && targetCount === 0) {
      removed += sourceCount;
    } else if (sourceCount !== targetCount) {
      changed += Math.abs(sourceCount - targetCount);
    }
  }

  return { added, removed, changed };
}

function getStructure($: cheerio.CheerioAPI): Record<string, number> {
  const structure: Record<string, number> = {};
  
  $('body *').each((_, el) => {
    const element = el as { tagName?: string };
    const tagName = element.tagName?.toLowerCase();
    if (tagName) {
      structure[tagName] = (structure[tagName] || 0) + 1;
    }
  });

  return structure;
}

export async function checkBrokenLinks(urls: string[]): Promise<string[]> {
  const broken: string[] = [];
  
  for (const url of urls) {
    try {
      const response = await request(url, {
        method: 'HEAD',
        headers: { 'User-Agent': 'WebCopyCompare/1.0' },
        dispatcher: insecureAgent,
      });
      
      if (response.statusCode >= 400) {
        broken.push(url);
      }
    } catch {
      broken.push(url);
    }
  }

  return broken;
}
