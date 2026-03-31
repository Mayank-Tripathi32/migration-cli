import { NextResponse } from 'next/server';
import { getAllComparisons, getSummary, findReportsDir } from '@/lib/db';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const reportPath = searchParams.get('path');
    
    const reportsDir = findReportsDir(reportPath);
    
    if (!reportsDir) {
      return NextResponse.json({
        success: false,
        error: 'No reports found. Run a comparison first.',
        availableReports: [],
      }, { status: 404 });
    }
    
    const comparisons = getAllComparisons(reportsDir);
    const summary = getSummary(reportsDir);
    
    return NextResponse.json({
      success: true,
      reportsDir,
      summary,
      comparisons,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json(
      { success: false, error: `Failed to load comparisons: ${message}` },
      { status: 500 }
    );
  }
}
