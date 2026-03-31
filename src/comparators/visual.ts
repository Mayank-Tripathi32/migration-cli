import { chromium, Browser, Page } from 'playwright';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import fs from 'fs/promises';
import path from 'path';
import { VisualResult, Viewport } from '../types/index.js';

let browser: Browser | null = null;

export async function initBrowser(): Promise<void> {
  if (!browser) {
    browser = await chromium.launch({
      headless: true,
      args: ['--ignore-certificate-errors'],
    });
  }
}

export async function closeBrowser(): Promise<void> {
  if (browser) {
    await browser.close();
    browser = null;
  }
}

export async function compareVisual(
  sourceUrl: string,
  targetUrl: string,
  viewport: Viewport,
  outputDir: string,
  threshold: number = 0.1
): Promise<VisualResult> {
  if (!browser) {
    await initBrowser();
  }

  const context = await browser!.newContext({
    viewport: { width: viewport.width, height: viewport.height },
    ignoreHTTPSErrors: true,
  });

  const urlSlug = createUrlSlug(sourceUrl);
  const screenshotDir = path.join(outputDir, 'screenshots', urlSlug);
  await fs.mkdir(screenshotDir, { recursive: true });

  const sourceScreenshotPath = path.join(screenshotDir, `source-${viewport.name}.png`);
  const targetScreenshotPath = path.join(screenshotDir, `target-${viewport.name}.png`);
  const diffScreenshotPath = path.join(screenshotDir, `diff-${viewport.name}.png`);

  try {
    // Capture source screenshot
    const sourcePage = await context.newPage();
    await captureScreenshot(sourcePage, sourceUrl, sourceScreenshotPath);
    await sourcePage.close();

    // Capture target screenshot
    const targetPage = await context.newPage();
    await captureScreenshot(targetPage, targetUrl, targetScreenshotPath);
    await targetPage.close();

    // Compare screenshots
    const result = await compareImages(
      sourceScreenshotPath,
      targetScreenshotPath,
      diffScreenshotPath,
      threshold
    );

    return {
      ...result,
      screenshots: {
        source: sourceScreenshotPath,
        target: targetScreenshotPath,
        diff: diffScreenshotPath,
      },
      viewport: viewport.name,
    };
  } finally {
    await context.close();
  }
}

async function captureScreenshot(page: Page, url: string, outputPath: string): Promise<void> {
  await page.goto(url, {
    waitUntil: 'networkidle',
    timeout: 30000,
  });

  // Wait for any lazy-loaded content
  await page.waitForTimeout(1000);

  // Scroll to load lazy content
  await autoScroll(page);

  // Capture full page screenshot
  await page.screenshot({
    path: outputPath,
    fullPage: true,
  });
}

async function autoScroll(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await new Promise<void>((resolve) => {
      let totalHeight = 0;
      const distance = 500;
      const timer = setInterval(() => {
        const scrollHeight = document.body.scrollHeight;
        window.scrollBy(0, distance);
        totalHeight += distance;

        if (totalHeight >= scrollHeight) {
          clearInterval(timer);
          window.scrollTo(0, 0);
          resolve();
        }
      }, 100);
    });
  });
}

async function compareImages(
  sourcePath: string,
  targetPath: string,
  diffPath: string,
  threshold: number
): Promise<Omit<VisualResult, 'screenshots' | 'viewport'>> {
  const sourceBuffer = await fs.readFile(sourcePath);
  const targetBuffer = await fs.readFile(targetPath);

  const sourceImg = PNG.sync.read(sourceBuffer);
  const targetImg = PNG.sync.read(targetBuffer);

  // Handle different image sizes by using the larger dimensions
  const width = Math.max(sourceImg.width, targetImg.width);
  const height = Math.max(sourceImg.height, targetImg.height);

  // Resize images to match if needed
  const normalizedSource = resizeImage(sourceImg, width, height);
  const normalizedTarget = resizeImage(targetImg, width, height);

  const diff = new PNG({ width, height });

  const diffPixels = pixelmatch(
    normalizedSource.data,
    normalizedTarget.data,
    diff.data,
    width,
    height,
    { threshold: 0.1 }
  );

  // Save diff image
  await fs.writeFile(diffPath, PNG.sync.write(diff));

  const totalPixels = width * height;
  const diffPercentage = (diffPixels / totalPixels) * 100;

  return {
    diffPercentage,
    diffPixels,
    totalPixels,
    passed: diffPercentage <= threshold,
  };
}

function resizeImage(img: PNG, targetWidth: number, targetHeight: number): PNG {
  if (img.width === targetWidth && img.height === targetHeight) {
    return img;
  }

  const resized = new PNG({ width: targetWidth, height: targetHeight, fill: true });
  
  // Fill with white background
  for (let i = 0; i < resized.data.length; i += 4) {
    resized.data[i] = 255;     // R
    resized.data[i + 1] = 255; // G
    resized.data[i + 2] = 255; // B
    resized.data[i + 3] = 255; // A
  }

  // Copy original image data
  for (let y = 0; y < img.height; y++) {
    for (let x = 0; x < img.width; x++) {
      const srcIdx = (y * img.width + x) * 4;
      const dstIdx = (y * targetWidth + x) * 4;
      resized.data[dstIdx] = img.data[srcIdx];
      resized.data[dstIdx + 1] = img.data[srcIdx + 1];
      resized.data[dstIdx + 2] = img.data[srcIdx + 2];
      resized.data[dstIdx + 3] = img.data[srcIdx + 3];
    }
  }

  return resized;
}

function createUrlSlug(url: string): string {
  try {
    const urlObj = new URL(url);
    const slug = urlObj.pathname
      .replace(/^\//, '')
      .replace(/\//g, '_')
      .replace(/[^a-zA-Z0-9_-]/g, '') || 'home';
    return slug.slice(0, 100);
  } catch {
    return 'unknown';
  }
}
