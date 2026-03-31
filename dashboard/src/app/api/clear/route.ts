import { NextResponse } from 'next/server';
import { findReportsDir } from '@/lib/db';
import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { keepScreenshots = true } = body;
    
    const reportsDir = findReportsDir(null);
    
    if (!reportsDir) {
      return NextResponse.json({ 
        success: false, 
        error: 'No reports directory found' 
      }, { status: 404 });
    }

    const dbPath = path.join(reportsDir, 'comparison.db');
    
    // Open database in write mode
    const db = new Database(dbPath);
    
    // Clear comparisons table
    const deleteResult = db.prepare('DELETE FROM comparisons').run();
    
    // Optionally clear discovered URLs too
    db.prepare('DELETE FROM discovered_urls').run();
    
    db.close();

    // Optionally delete screenshot files
    let screenshotsDeleted = 0;
    if (!keepScreenshots) {
      const screenshotsDir = path.join(reportsDir, 'screenshots');
      if (fs.existsSync(screenshotsDir)) {
        fs.rmSync(screenshotsDir, { recursive: true, force: true });
        screenshotsDeleted = 1;
      }
    }

    return NextResponse.json({
      success: true,
      message: `Cleared ${deleteResult.changes} comparison records`,
      screenshotsDeleted: !keepScreenshots,
      reportsDir,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ 
      success: false, 
      error: `Failed to clear data: ${message}` 
    }, { status: 500 });
  }
}
