'use client';

import { CheckCircle, XCircle, AlertTriangle, Clock, FileText } from 'lucide-react';
import type { ReportSummary } from '@/lib/db';

interface SummaryCardsProps {
  summary: ReportSummary;
}

export function SummaryCards({ summary }: SummaryCardsProps) {
  const formatDuration = (ms: number) => {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    const hours = Math.floor(minutes / 60);
    if (hours > 0) return `${hours}h ${minutes % 60}m`;
    if (minutes > 0) return `${minutes}m ${seconds % 60}s`;
    return `${seconds}s`;
  };

  const passRate = summary.compared > 0 
    ? ((summary.passed / summary.compared) * 100).toFixed(1) 
    : '0';

  const cards = [
    {
      label: 'Total URLs',
      value: summary.totalUrls,
      icon: FileText,
      gradient: 'from-indigo-500 to-blue-500',
      iconBg: 'bg-indigo-100',
      iconColor: 'text-indigo-600',
    },
    {
      label: 'Passed',
      value: summary.passed,
      icon: CheckCircle,
      gradient: 'from-emerald-500 to-green-500',
      iconBg: 'bg-emerald-100',
      iconColor: 'text-emerald-600',
    },
    {
      label: 'Failed',
      value: summary.failed,
      icon: XCircle,
      gradient: 'from-rose-500 to-red-500',
      iconBg: 'bg-rose-100',
      iconColor: 'text-rose-600',
    },
    {
      label: 'Errors',
      value: summary.errors,
      icon: AlertTriangle,
      gradient: 'from-amber-500 to-orange-500',
      iconBg: 'bg-amber-100',
      iconColor: 'text-amber-600',
    },
    {
      label: 'Duration',
      value: formatDuration(summary.duration),
      icon: Clock,
      gradient: 'from-purple-500 to-violet-500',
      iconBg: 'bg-purple-100',
      iconColor: 'text-purple-600',
    },
  ];

  return (
    <div className="space-y-4">
      {/* Pass Rate Banner */}
      <div className="card bg-gradient-to-r from-indigo-600 via-purple-600 to-indigo-700 text-white p-6">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-indigo-200 text-sm font-medium">Pass Rate</div>
            <div className="text-4xl font-bold">{passRate}%</div>
          </div>
          <div className="text-right">
            <div className="text-indigo-200 text-sm">Compared: {summary.compared}</div>
            <div className="text-indigo-200 text-sm">
              {new Date(summary.startTime).toLocaleDateString()} {new Date(summary.startTime).toLocaleTimeString()}
            </div>
          </div>
        </div>
        {/* Progress bar */}
        <div className="mt-4 h-2 bg-white/20 rounded-full overflow-hidden">
          <div 
            className="h-full bg-white rounded-full transition-all duration-500"
            style={{ width: `${passRate}%` }}
          />
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {cards.map((card) => (
          <div 
            key={card.label} 
            className="card flex items-center gap-4 hover:shadow-md transition-shadow"
          >
            <div className={`p-3 rounded-xl ${card.iconBg}`}>
              <card.icon className={`w-6 h-6 ${card.iconColor}`} />
            </div>
            <div>
              <div className="text-2xl font-bold tracking-tight">{card.value}</div>
              <div className="text-sm text-gray-500 font-medium">{card.label}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
