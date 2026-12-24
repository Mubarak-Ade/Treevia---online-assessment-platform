import * as React from 'react';
import { useParams } from 'react-router';
import { Download, Inbox, Loader2 } from 'lucide-react';
import {
    createDataGridColumnHelper,
    DataGrid,
    ShadcnDataGrid,
    useDataGrid,
} from '@/components/shared/data-grid';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorState } from '@/components/shared/ErrorState';
import { SearchInput } from '@/components/shared/SearchInput';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useAssessmentResults } from '@/features/assessments/queries';
import type { AssessmentResult } from '@/features/assessments/assessment.api';

const EMPTY_RESULTS: AssessmentResult[] = [];

function formatDurationMs(ms: number): string {
    const totalSeconds = Math.max(0, Math.floor(ms / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    if (minutes === 0) return `${seconds}s`;
    return `${minutes}m ${seconds}s`;
}

const columnHelper = createDataGridColumnHelper<AssessmentResult>();

const resultColumns = columnHelper.columns([
    columnHelper.accessor('studentName', {
        header: 'Student',
        sortFn: 'alphanumeric',
        cell: ({ row }) => (
            <div>
                <p className="font-semibold text-slate-900">{row.original.studentName}</p>
                <p className="text-[11px] text-slate-400 font-mono">{row.original.studentId}</p>
            </div>
        ),
    }),
    columnHelper.accessor('score', {
        header: 'Points',
        sortFn: 'basic',
        cell: ({ row }) => (
            <span className="font-medium text-slate-800">
                {row.original.score} / {row.original.maxScore}
            </span>
        ),
    }),
    columnHelper.accessor('percentage', {
        header: 'Percentage',
        sortFn: 'basic',
        cell: ({ getValue }) => {
            const pct = getValue();
            return (
                <div className="flex items-center gap-2">
                    <span className="font-bold text-emerald-700">{pct}%</span>
                    <div className="w-16 bg-slate-100 h-1.5 rounded-full overflow-hidden">
                        <div
                            className="bg-emerald-600 h-full rounded-full"
                            style={{ width: `${pct}%` }}
                        />
                    </div>
                </div>
            );
        },
    }),
    columnHelper.accessor('timeTakenMs', {
        header: 'Duration',
        sortFn: 'basic',
        cell: ({ getValue }) => (
            <span className="text-slate-600">{formatDurationMs(getValue())}</span>
        ),
    }),
    columnHelper.accessor('letterGrade', {
        header: 'Letter Grade',
        sortFn: 'alphanumeric',
        cell: ({ getValue }) => (
            <span className="px-2 py-0.5 rounded text-xs font-bold bg-slate-100 text-slate-800">
                {getValue()}
            </span>
        ),
    }),
]);

export function AssessmentResultsPage() {
    const { assessmentId = '' } = useParams();
    const { data: results, isLoading, error, refetch } = useAssessmentResults(assessmentId);
    const rows = results ?? EMPTY_RESULTS;

    const summary = React.useMemo(() => {
        if (rows.length === 0) {
            return { median: null as number | null, highest: null as AssessmentResult | null, passRate: null as number | null, passCount: 0, count: 0 };
        }
        const sorted = [...rows].map((r) => r.percentage).sort((a, b) => a - b);
        const mid = Math.floor(sorted.length / 2);
        const median =
            sorted.length % 2 === 1
                ? sorted[mid]
                : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
        const highest = rows.reduce((best, row) =>
            row.percentage > best.percentage ? row : best,
        );
        const passCount = rows.filter((row) => row.percentage >= 50).length;

        return {
            median,
            highest,
            passRate: Math.round((passCount / rows.length) * 100),
            passCount,
            count: rows.length,
        };
    }, [rows]);

    const table = useDataGrid({
        data: rows,
        columns: resultColumns,
        getRowId: (r) => r.id,
        globalFilterFn: (row, _columnId, filterValue) => {
            const q = String(filterValue).trim().toLowerCase();
            if (!q) return true;
            return (
                row.original.studentName.toLowerCase().includes(q) ||
                row.original.studentId.toLowerCase().includes(q) ||
                row.original.studentEmail.toLowerCase().includes(q)
            );
        },
    });

    const handleExport = () => {
        if (rows.length === 0) return;
        const header = [
            'Student Name',
            'Student ID',
            'Email',
            'Score',
            'Max Score',
            'Percentage',
            'Letter Grade',
            'Time Taken (seconds)',
        ];
        const csvRows = rows.map((row) => [
            row.studentName,
            row.studentId,
            row.studentEmail,
            row.score,
            row.maxScore,
            row.percentage,
            row.letterGrade,
            Math.round(row.timeTakenMs / 1000),
        ]);
        const csv = [header, ...csvRows]
            .map((cells) =>
                cells.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','),
            )
            .join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = `assessment-${assessmentId}-results.csv`;
        link.click();
        URL.revokeObjectURL(url);
    };

    if (isLoading) {
        return (
            <div className="flex items-center justify-center py-12">
                <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
            </div>
        );
    }

    if (error) {
        return (
            <ErrorState
                title="Failed to load results"
                message={error.message || "We couldn't fetch results for this assessment."}
                onRetry={() => refetch()}
            />
        );
    }

    return (
        <div className="space-y-6">
            {/* Quick Result Summary Banner */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <Card className="bg-white border-slate-200/80 shadow-2xs">
                    <CardContent className="p-4">
                        <span className="text-xs text-slate-500 font-medium">Class Median</span>
                        <p className="text-2xl font-bold text-slate-900 mt-1">
                            {summary.median !== null ? `${summary.median}%` : '—'}
                        </p>
                        <span className="text-[11px] text-slate-400">
                            {summary.count > 0
                                ? `Across ${summary.count} graded submission${summary.count === 1 ? '' : 's'}`
                                : 'No graded submissions yet'}
                        </span>
                    </CardContent>
                </Card>
                <Card className="bg-white border-slate-200/80 shadow-2xs">
                    <CardContent className="p-4">
                        <span className="text-xs text-slate-500 font-medium">Highest Score</span>
                        <p className="text-2xl font-bold text-emerald-700 mt-1">
                            {summary.highest ? `${summary.highest.percentage}%` : '—'}
                        </p>
                        <span className="text-[11px] text-slate-400">
                            {summary.highest
                                ? `${summary.highest.score} / ${summary.highest.maxScore} points`
                                : 'No graded submissions yet'}
                        </span>
                    </CardContent>
                </Card>
                <Card className="bg-white border-slate-200/80 shadow-2xs">
                    <CardContent className="p-4">
                        <span className="text-xs text-slate-500 font-medium">Pass Rate</span>
                        <p className="text-2xl font-bold text-slate-900 mt-1">
                            {summary.passRate !== null ? `${summary.passRate}%` : '—'}
                        </p>
                        <span className="text-[11px] text-slate-400">
                            {summary.count > 0
                                ? `${summary.passCount} of ${summary.count} scored 50% or higher`
                                : 'No graded submissions yet'}
                        </span>
                    </CardContent>
                </Card>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <DataGrid.Search table={table}>
                    {({ value, onChange }) => (
                        <SearchInput
                            value={value}
                            onChange={onChange}
                            placeholder="Search results by student..."
                            className="w-full sm:w-80"
                        />
                    )}
                </DataGrid.Search>

                <Button
                    variant="outline"
                    size="sm"
                    disabled={rows.length === 0}
                    onClick={handleExport}
                    className="text-xs border-slate-200 text-slate-700 gap-1.5 self-start sm:self-auto"
                >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export Gradebook CSV</span>
                </Button>
            </div>

            <ShadcnDataGrid
                table={table}
                aria-label="Assessment results"
                renderEmpty={() => (
                    <EmptyState
                        icon={<Inbox className="w-6 h-6 text-slate-400" />}
                        title="No graded submissions"
                        description="No student has submitted this assessment yet."
                        className="border-0 rounded-none bg-transparent py-12"
                    />
                )}
            />
        </div>
    );
}
