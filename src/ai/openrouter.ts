import { request } from 'undici';
import fs from 'fs/promises';
import { AIAnalysisResult, AIChange } from '../types/index.js';

const OPENROUTER_API_URL = 'https://openrouter.ai/api/v1/chat/completions';

interface OpenRouterConfig {
  apiKey: string;
  model?: string;
}

export async function analyzeVisualDiff(
  sourceScreenshotPath: string,
  targetScreenshotPath: string,
  diffScreenshotPath: string,
  config: OpenRouterConfig
): Promise<AIAnalysisResult> {
  const model = config.model || 'anthropic/claude-3.5-sonnet';

  // Read images and convert to base64
  const [sourceImage, targetImage, diffImage] = await Promise.all([
    readImageAsBase64(sourceScreenshotPath),
    readImageAsBase64(targetScreenshotPath),
    readImageAsBase64(diffScreenshotPath),
  ]);

  const prompt = `You are a visual QA expert analyzing website migration differences. 

Analyze these three images:
1. Source (original website)
2. Target (migrated website)  
3. Diff (highlighted differences)

Provide a JSON response with this exact structure:
{
  "summary": "Brief description of the overall changes",
  "severity": "critical|major|minor|cosmetic",
  "changes": [
    {
      "description": "Description of specific change",
      "category": "layout|content|style|functionality",
      "impact": "high|medium|low"
    }
  ],
  "recommendation": "What action should be taken"
}

Severity guide:
- critical: Broken layout, missing critical content, functionality issues
- major: Significant visual differences, content changes
- minor: Small visual tweaks, minor spacing issues
- cosmetic: Barely noticeable differences, font rendering

Focus on meaningful differences, not pixel-perfect matching.`;

  const response = await request(OPENROUTER_API_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://github.com/web-copy-compare',
      'X-Title': 'Migration Check',
    },
    body: JSON.stringify({
      model,
      messages: [
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            {
              type: 'image_url',
              image_url: { url: `data:image/png;base64,${sourceImage}` },
            },
            {
              type: 'image_url',
              image_url: { url: `data:image/png;base64,${targetImage}` },
            },
            {
              type: 'image_url',
              image_url: { url: `data:image/png;base64,${diffImage}` },
            },
          ],
        },
      ],
      max_tokens: 1000,
    }),
  });

  if (response.statusCode !== 200) {
    const errorBody = await response.body.text();
    throw new Error(`OpenRouter API error: ${response.statusCode} - ${errorBody}`);
  }

  const data = await response.body.json() as any;
  const content = data.choices?.[0]?.message?.content || '';

  // Parse JSON from response
  const jsonMatch = content.match(/\{[\s\S]*\}/);
  if (!jsonMatch) {
    return {
      summary: content,
      severity: 'minor',
      changes: [],
      recommendation: 'Manual review recommended',
    };
  }

  try {
    const parsed = JSON.parse(jsonMatch[0]);
    return {
      summary: parsed.summary || content,
      severity: parsed.severity || 'minor',
      changes: (parsed.changes || []).map((c: any): AIChange => ({
        description: c.description || '',
        category: c.category || 'style',
        impact: c.impact || 'low',
      })),
      recommendation: parsed.recommendation || '',
    };
  } catch {
    return {
      summary: content,
      severity: 'minor',
      changes: [],
      recommendation: 'Manual review recommended',
    };
  }
}

async function readImageAsBase64(filePath: string): Promise<string> {
  const buffer = await fs.readFile(filePath);
  return buffer.toString('base64');
}

export async function summarizeComparison(
  sourceUrl: string,
  targetUrl: string,
  results: {
    visualPassed: boolean;
    contentSimilarity: number;
    seoIssues: number;
    performanceDiff: number;
  },
  config: OpenRouterConfig
): Promise<string> {
  const model = config.model || 'anthropic/claude-3.5-sonnet';

  const prompt = `Summarize this website migration comparison in 2-3 sentences:

Source: ${sourceUrl}
Target: ${targetUrl}

Results:
- Visual test: ${results.visualPassed ? 'PASSED' : 'FAILED'}
- Content similarity: ${(results.contentSimilarity * 100).toFixed(1)}%
- SEO issues found: ${results.seoIssues}
- Performance change: ${results.performanceDiff > 0 ? '+' : ''}${results.performanceDiff}ms

Provide a brief, actionable summary for a technical reviewer.`;

  const response = await request(OPENROUTER_API_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${config.apiKey}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'https://github.com/web-copy-compare',
      'X-Title': 'Migration Check',
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 200,
    }),
  });

  if (response.statusCode !== 200) {
    throw new Error(`OpenRouter API error: ${response.statusCode}`);
  }

  const data = await response.body.json() as any;
  return data.choices?.[0]?.message?.content || 'Unable to generate summary';
}
