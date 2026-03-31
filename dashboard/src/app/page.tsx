'use client';

import { useEffect, useState } from 'react';
import { SummaryCards } from '@/components/SummaryCards';
import { ComparisonTable } from '@/components/ComparisonTable';
import { RefreshCw, FileSearch, Trash2, AlertCircle } from 'lucide-react';
import type { ComparisonResult, ReportSummary } from '@/lib/db';

interface ApiResponse {
  success: boolean;
  summary?: ReportSummary;
  comparisons?: ComparisonResult[];
  reportsDir?: string;
  error?: string;
}

export default function Dashboard() {
  const [data, setData] = useState<ApiResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [clearing, setClearing] = useState(false);
  const [showClearConfirm, setShowClearConfirm] = useState(false);

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/comparisons');
      const json = await res.json();
      if (json.success) {
        setData(json);
      } else {
        setError(json.error || 'Failed to load data');
      }
    } catch (err) {
      setError('Failed to connect to API');
    } finally {
      setLoading(false);
    }
  };

  const clearData = async (keepScreenshots: boolean) => {
    setClearing(true);
    try {
      const res = await fetch('/api/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keepScreenshots }),
      });
      const json = await res.json();
      if (json.success) {
        setShowClearConfirm(false);
        fetchData();
      } else {
        alert('Failed to clear: ' + json.error);
      }
    } catch (err) {
      alert('Failed to clear data');
    } finally {
      setClearing(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="flex items-center gap-3 text-gray-500">
          <RefreshCw className="w-6 h-6 animate-spin" />
          <span>Loading comparison data...</span>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="card max-w-md text-center">
          <FileSearch className="w-12 h-12 text-gray-400 mx-auto mb-4" />
          <h2 className="text-xl font-semibold mb-2">No Data Found</h2>
          <p className="text-gray-500 mb-4">{error}</p>
          <p className="text-sm text-gray-400">
            Run a comparison first:
            <code className="block mt-2 p-2 bg-gray-100 rounded text-left">
              wcc compare -s https://old.com -t https://new.com
            </code>
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen">
      {/* Header */}
      <header className="bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-700 text-white py-6 px-6 mb-8 shadow-lg">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Web Copy Compare</h1>
            <p className="text-indigo-200 text-sm">Migration Comparison Dashboard</p>
            {data?.reportsDir && (
              <p className="text-indigo-300 text-xs font-mono mt-1 opacity-75">
                {data.reportsDir}
              </p>
            )}
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={() => setShowClearConfirm(true)}
              className="btn bg-white/10 hover:bg-red-500/80 text-white border border-white/20"
              title="Clear comparison data"
            >
              <Trash2 className="w-4 h-4" />
              Clear
            </button>
            <button
              onClick={fetchData}
              disabled={loading}
              className="btn bg-white/20 hover:bg-white/30 text-white border border-white/20"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
          </div>
        </div>
      </header>

      {/* Clear Confirmation Modal */}
      {showClearConfirm && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="card max-w-md w-full">
            <div className="flex items-start gap-4 mb-4">
              <div className="p-2 bg-red-100 rounded-full">
                <AlertCircle className="w-6 h-6 text-red-600" />
              </div>
              <div>
                <h3 className="text-lg font-semibold">Clear Report Data?</h3>
                <p className="text-gray-500 text-sm mt-1">
                  This will remove all comparison records from the database. You can choose to keep or delete screenshot files.
                </p>
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <button
                onClick={() => clearData(true)}
                disabled={clearing}
                className="btn btn-danger w-full justify-center"
              >
                {clearing ? 'Clearing...' : 'Clear DB Only (Keep Screenshots)'}
              </button>
              <button
                onClick={() => clearData(false)}
                disabled={clearing}
                className="btn bg-red-100 text-red-700 hover:bg-red-200 w-full justify-center"
              >
                Clear Everything (DB + Screenshots)
              </button>
              <button
                onClick={() => setShowClearConfirm(false)}
                className="btn btn-secondary w-full justify-center mt-2"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="max-w-7xl mx-auto px-6 pb-12">
        {data?.summary && (
          <div className="mb-8">
            <SummaryCards summary={data.summary} />
          </div>
        )}

        {data?.comparisons && (
          <ComparisonTable comparisons={data.comparisons} />
        )}
      </main>
    </div>
  );
}
