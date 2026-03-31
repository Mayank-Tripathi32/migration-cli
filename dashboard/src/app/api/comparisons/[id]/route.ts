import { NextResponse } from 'next/server';
import { getComparison } from '@/lib/db';
import path from 'path';

const REPORTS_DIR = process.env.REPORTS_DIR || path.join(process.cwd(), '..', 'reports');

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const comparison = getComparison(REPORTS_DIR, id);
    
    if (!comparison) {
      return NextResponse.json(
        { success: false, error: 'Comparison not found' },
        { status: 404 }
      );
    }
    
    return NextResponse.json({
      success: true,
      comparison,
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, error: 'Failed to load comparison' },
      { status: 500 }
    );
  }
}
