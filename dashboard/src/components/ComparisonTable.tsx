'use client';

import { useState, useMemo } from 'react';
import { CheckCircle, XCircle, AlertTriangle, ExternalLink, ChevronDown, ChevronUp, ChevronLeft, ChevronRight, Eye } from 'lucide-react';
import type { ComparisonResult } from '@/lib/db';

interface ComparisonTableProps {
  comparisons: ComparisonResult[];
}

type FilterType = 'all' | 'passed' | 'failed' | 'error';
const ITEMS_PER_PAGE = 20;

export function ComparisonTable({ comparisons }: ComparisonTableProps) {
  const [filter, setFilter] = useState<FilterType>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [sortBy, setSortBy] = useState<'path' | 'diff' | 'content' | 'timestamp'>('timestamp');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  const filteredComparisons = useMemo(() => {
    let filtered = comparisons.filter((c) => {
      const matchesSearch = c.path.toLowerCase().includes(search.toLowerCase());
      if (!matchesSearch) return false;

      switch (filter) {
        case 'passed':
          return c.status === 'success' && c.visual?.passed;
        case 'failed':
          return c.status === 'success' && !c.visual?.passed;
        case 'error':
          return c.status === 'error';
        default:
          return true;
      }
    });

    // Sort
    filtered.sort((a, b) => {
      let cmp = 0;
      switch (sortBy) {
        case 'path':
          cmp = a.path.localeCompare(b.path);
          break;
        case 'diff':
          cmp = (a.visual?.diffPercentage || 0) - (b.visual?.diffPercentage || 0);
          break;
        case 'content':
          cmp = (a.content?.textDiff.similarity || 0) - (b.content?.textDiff.similarity || 0);
          break;
        case 'timestamp':
          cmp = new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime();
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return filtered;
  }, [comparisons, filter, search, sortBy, sortDir]);

  // Pagination
  const totalPages = Math.ceil(filteredComparisons.length / ITEMS_PER_PAGE);
  const paginatedComparisons = filteredComparisons.slice(
    (currentPage - 1) * ITEMS_PER_PAGE,
    currentPage * ITEMS_PER_PAGE
  );

  // Reset page when filter changes
  const handleFilterChange = (f: FilterType) => {
    setFilter(f);
    setCurrentPage(1);
  };

  const handleSearch = (value: string) => {
    setSearch(value);
    setCurrentPage(1);
  };

  const getStatusIcon = (result: ComparisonResult) => {
    if (result.status === 'error') {
      return <AlertTriangle className="w-5 h-5 text-yellow-500" />;
    }
    if (result.visual?.passed) {
      return <CheckCircle className="w-5 h-5 text-green-500" />;
    }
    return <XCircle className="w-5 h-5 text-red-500" />;
  };

  const getStatusBadge = (result: ComparisonResult) => {
    if (result.status === 'error') {
      return <span className="badge badge-warning">Error</span>;
    }
    if (result.visual?.passed) {
      return <span className="badge badge-success">Passed</span>;
    }
    return <span className="badge badge-error">Failed</span>;
  };

  const handleSort = (column: typeof sortBy) => {
    if (sortBy === column) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc');
    } else {
      setSortBy(column);
      setSortDir('desc');
    }
  };

  const SortIcon = ({ column }: { column: typeof sortBy }) => {
    if (sortBy !== column) return null;
    return sortDir === 'asc' ? <ChevronUp className="w-4 h-4 inline" /> : <ChevronDown className="w-4 h-4 inline" />;
  };

  // Count by status for filter badges
  const counts = useMemo(() => ({
    all: comparisons.length,
    passed: comparisons.filter(c => c.status === 'success' && c.visual?.passed).length,
    failed: comparisons.filter(c => c.status === 'success' && !c.visual?.passed).length,
    error: comparisons.filter(c => c.status === 'error').length,
  }), [comparisons]);

  return (
    <div className="card">
      {/* Filters and Search */}
      <div className="flex flex-col md:flex-row gap-4 mb-6">
        <input
          type="text"
          placeholder="Search URLs..."
          value={search}
          onChange={(e) => handleSearch(e.target.value)}
          className="flex-1 px-4 py-2 border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 dark:bg-gray-800 dark:border-gray-700"
        />
        <div className="flex gap-2 flex-wrap">
          {(['all', 'passed', 'failed', 'error'] as FilterType[]).map((f) => (
            <button
              key={f}
              onClick={() => handleFilterChange(f)}
              className={`btn ${filter === f ? 'btn-primary' : 'btn-secondary'} relative`}
            >
              {f.charAt(0).toUpperCase() + f.slice(1)}
              <span className="ml-1 text-xs opacity-75">({counts[f]})</span>
            </button>
          ))}
        </div>
      </div>

      {/* Results info */}
      <div className="flex justify-between items-center mb-4 text-sm text-gray-500">
        <span>
          Showing {paginatedComparisons.length} of {filteredComparisons.length} results
          {search && ` matching "${search}"`}
        </span>
        {totalPages > 1 && (
          <span>Page {currentPage} of {totalPages}</span>
        )}
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-gray-200 dark:border-gray-700">
              <th className="text-left py-3 px-4 font-medium text-gray-600 dark:text-gray-300">Status</th>
              <th 
                className="text-left py-3 px-4 font-medium text-gray-600 dark:text-gray-300 cursor-pointer hover:text-blue-600"
                onClick={() => handleSort('path')}
              >
                Path <SortIcon column="path" />
              </th>
              <th 
                className="text-left py-3 px-4 font-medium text-gray-600 dark:text-gray-300 cursor-pointer hover:text-blue-600"
                onClick={() => handleSort('diff')}
              >
                Visual Diff <SortIcon column="diff" />
              </th>
              <th 
                className="text-left py-3 px-4 font-medium text-gray-600 dark:text-gray-300 cursor-pointer hover:text-blue-600"
                onClick={() => handleSort('content')}
              >
                Content <SortIcon column="content" />
              </th>
              <th className="text-left py-3 px-4 font-medium text-gray-600 dark:text-gray-300">SEO</th>
              <th className="text-left py-3 px-4 font-medium text-gray-600 dark:text-gray-300">Quick Links</th>
            </tr>
          </thead>
          <tbody>
            {paginatedComparisons.map((comparison) => (
              <ComparisonRow
                key={comparison.id}
                comparison={comparison}
                isExpanded={expandedId === comparison.id}
                onToggle={() => setExpandedId(expandedId === comparison.id ? null : comparison.id)}
                getStatusIcon={getStatusIcon}
                getStatusBadge={getStatusBadge}
              />
            ))}
          </tbody>
        </table>
      </div>

      {/* Empty state */}
      {filteredComparisons.length === 0 && (
        <div className="text-center py-12 text-gray-500">
          No comparisons match your filters
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex justify-center items-center gap-2 mt-6 pt-4 border-t border-gray-200 dark:border-gray-700">
          <button
            onClick={() => setCurrentPage(1)}
            disabled={currentPage === 1}
            className="btn btn-secondary disabled:opacity-50"
          >
            First
          </button>
          <button
            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
            disabled={currentPage === 1}
            className="btn btn-secondary disabled:opacity-50"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          
          <div className="flex gap-1">
            {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
              let page: number;
              if (totalPages <= 5) {
                page = i + 1;
              } else if (currentPage <= 3) {
                page = i + 1;
              } else if (currentPage >= totalPages - 2) {
                page = totalPages - 4 + i;
              } else {
                page = currentPage - 2 + i;
              }
              return (
                <button
                  key={page}
                  onClick={() => setCurrentPage(page)}
                  className={`btn ${currentPage === page ? 'btn-primary' : 'btn-secondary'} w-10`}
                >
                  {page}
                </button>
              );
            })}
          </div>

          <button
            onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))}
            disabled={currentPage === totalPages}
            className="btn btn-secondary disabled:opacity-50"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            onClick={() => setCurrentPage(totalPages)}
            disabled={currentPage === totalPages}
            className="btn btn-secondary disabled:opacity-50"
          >
            Last
          </button>
        </div>
      )}
    </div>
  );
}

// Separate row component for better organization
function ComparisonRow({ 
  comparison, 
  isExpanded, 
  onToggle,
  getStatusIcon,
  getStatusBadge,
}: { 
  comparison: ComparisonResult;
  isExpanded: boolean;
  onToggle: () => void;
  getStatusIcon: (r: ComparisonResult) => React.ReactNode;
  getStatusBadge: (r: ComparisonResult) => React.ReactNode;
}) {
  return (
    <>
      <tr
        className="border-b border-gray-100 dark:border-gray-800 hover:bg-gray-50 dark:hover:bg-gray-800 cursor-pointer"
        onClick={onToggle}
      >
        <td className="py-3 px-4">
          <div className="flex items-center gap-2">
            {getStatusIcon(comparison)}
            {getStatusBadge(comparison)}
          </div>
        </td>
        <td className="py-3 px-4">
          <div className="font-mono text-sm truncate max-w-md" title={comparison.path}>
            {comparison.path}
          </div>
        </td>
        <td className="py-3 px-4">
          {comparison.visual ? (
            <span className={`font-medium ${comparison.visual.passed ? 'text-green-600' : 'text-red-600'}`}>
              {comparison.visual.diffPercentage.toFixed(2)}%
            </span>
          ) : (
            <span className="text-gray-400">-</span>
          )}
        </td>
        <td className="py-3 px-4">
          {comparison.content ? (
            <span className={`font-medium ${comparison.content.textDiff.similarity > 0.9 ? 'text-green-600' : 'text-yellow-600'}`}>
              {(comparison.content.textDiff.similarity * 100).toFixed(1)}%
            </span>
          ) : (
            <span className="text-gray-400">-</span>
          )}
        </td>
        <td className="py-3 px-4">
          {comparison.seo?.issues ? (
            <span className={`font-medium ${comparison.seo.issues.length === 0 ? 'text-green-600' : 'text-yellow-600'}`}>
              {comparison.seo.issues.length} issues
            </span>
          ) : (
            <span className="text-gray-400">-</span>
          )}
        </td>
        <td className="py-3 px-4">
          <div className="flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
            <a
              href={comparison.sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-blue-500 hover:text-blue-700 text-sm"
              title="Open source URL"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Source</span>
            </a>
            <a
              href={comparison.targetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 text-purple-500 hover:text-purple-700 text-sm"
              title="Open target URL"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Target</span>
            </a>
            <button
              onClick={onToggle}
              className="flex items-center gap-1 text-gray-500 hover:text-gray-700 text-sm"
            >
              <Eye className="w-4 h-4" />
              {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
        </td>
      </tr>
      {isExpanded && (
        <tr>
          <td colSpan={6} className="bg-gray-50 dark:bg-gray-900 p-6">
            <ComparisonDetails comparison={comparison} />
          </td>
        </tr>
      )}
    </>
  );
}

function ComparisonDetails({ comparison }: { comparison: ComparisonResult }) {
  return (
    <div className="space-y-6">
      {/* Quick URL Access */}
      <div className="flex flex-wrap gap-4 p-4 bg-blue-50 dark:bg-blue-900/20 rounded-lg">
        <div className="flex-1 min-w-[200px]">
          <div className="text-xs text-gray-500 mb-1">Source URL</div>
          <a 
            href={comparison.sourceUrl} 
            target="_blank" 
            rel="noopener noreferrer"
            className="text-blue-600 hover:underline break-all text-sm font-mono"
          >
            {comparison.sourceUrl}
          </a>
        </div>
        <div className="flex-1 min-w-[200px]">
          <div className="text-xs text-gray-500 mb-1">Target URL</div>
          <a 
            href={comparison.targetUrl} 
            target="_blank" 
            rel="noopener noreferrer"
            className="text-purple-600 hover:underline break-all text-sm font-mono"
          >
            {comparison.targetUrl}
          </a>
        </div>
        <div className="flex items-end gap-2">
          <a
            href={comparison.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-primary text-sm"
          >
            Open Source
          </a>
          <a
            href={comparison.targetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-secondary text-sm"
          >
            Open Target
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {comparison.visual?.screenshots && (
        <div className="lg:col-span-2">
          <h4 className="font-semibold mb-3">Visual Comparison ({comparison.visual.diffPercentage.toFixed(2)}% different)</h4>
          <div className="grid grid-cols-3 gap-4">
            <div className="text-center">
              <div className="text-xs text-gray-500 mb-1">Source</div>
              <img
                src={`/api/screenshots?path=${encodeURIComponent(comparison.visual.screenshots.source)}`}
                alt="Source"
                className="w-full h-auto border rounded"
              />
            </div>
            <div className="text-center">
              <div className="text-xs text-gray-500 mb-1">Target</div>
              <img
                src={`/api/screenshots?path=${encodeURIComponent(comparison.visual.screenshots.target)}`}
                alt="Target"
                className="w-full h-auto border rounded"
              />
            </div>
            <div className="text-center">
              <div className="text-xs text-gray-500 mb-1">Diff ({comparison.visual.diffPercentage.toFixed(2)}%)</div>
              <img
                src={`/api/screenshots?path=${encodeURIComponent(comparison.visual.screenshots.diff)}`}
                alt="Diff"
                className="w-full h-auto border rounded"
              />
            </div>
          </div>
        </div>
      )}

      {comparison.seo?.issues && comparison.seo.issues.length > 0 && (
        <div>
          <h4 className="font-semibold mb-3">SEO Issues</h4>
          <div className="space-y-2">
            {comparison.seo.issues.map((issue, i) => (
              <div
                key={i}
                className={`p-3 rounded border-l-4 ${
                  issue.severity === 'error'
                    ? 'border-red-500 bg-red-50'
                    : issue.severity === 'warning'
                    ? 'border-yellow-500 bg-yellow-50'
                    : 'border-blue-500 bg-blue-50'
                }`}
              >
                <div className="font-medium">{issue.field}</div>
                <div className="text-sm text-gray-600">
                  {issue.type}: {issue.sourceValue && `"${issue.sourceValue}"`}
                  {issue.targetValue && ` → "${issue.targetValue}"`}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {comparison.performance && (
        <div>
          <h4 className="font-semibold mb-3">Performance</h4>
          <div className="grid grid-cols-2 gap-4">
            <div className="p-3 bg-gray-100 rounded">
              <div className="text-sm text-gray-500">Load Time Diff</div>
              <div className={`font-semibold ${comparison.performance.comparison.loadTimeDiff > 0 ? 'text-red-600' : 'text-green-600'}`}>
                {comparison.performance.comparison.loadTimeDiff > 0 ? '+' : ''}
                {comparison.performance.comparison.loadTimeDiff}ms
              </div>
            </div>
            <div className="p-3 bg-gray-100 rounded">
              <div className="text-sm text-gray-500">LCP Diff</div>
              <div className={`font-semibold ${comparison.performance.comparison.lcpDiff > 0 ? 'text-red-600' : 'text-green-600'}`}>
                {comparison.performance.comparison.lcpDiff > 0 ? '+' : ''}
                {comparison.performance.comparison.lcpDiff.toFixed(0)}ms
              </div>
            </div>
          </div>
        </div>
      )}

      {comparison.ai && (
        <div>
          <h4 className="font-semibold mb-3">AI Analysis</h4>
          <div className={`p-3 rounded ${
            comparison.ai.severity === 'critical' ? 'bg-red-50' :
            comparison.ai.severity === 'major' ? 'bg-yellow-50' :
            'bg-green-50'
          }`}>
            <div className="font-medium mb-2">{comparison.ai.summary}</div>
            {comparison.ai.recommendation && (
              <div className="text-sm text-gray-600">
                <strong>Recommendation:</strong> {comparison.ai.recommendation}
              </div>
            )}
          </div>
        </div>
      )}

      {comparison.error && (
        <div className="col-span-2">
          <h4 className="font-semibold mb-3 text-red-600">Error</h4>
          <div className="p-3 bg-red-50 rounded text-red-700">
            {comparison.error}
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
