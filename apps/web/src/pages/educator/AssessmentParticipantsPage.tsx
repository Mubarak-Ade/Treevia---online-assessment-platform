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
import { SearchInput } from '@/components/shared/SearchInput';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { Button } from '@/components/ui/button';
import { useParticipants } from '@/features/assessments/queries';
import type { Participant } from '@/features/assessments/assessment.api';

const EMPTY_PARTICIPANTS: Participant[] = [];
const columnHelper = createDataGridColumnHelper<Participant>();

function formatTimestamp(dateStr: string | null) {
    if (!dateStr) return '—';
    const date = new Date(dateStr);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);

    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;

    const today = new Date().toDateString();
    const dateDay = date.toDateString();
    const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

    if (today === dateDay) return `Today, ${time}`;
    return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) + ', ' + time;
}

const participantColumns = columnHelper.columns([
    columnHelper.accessor('studentName', {
        header: 'Student Name',
        sortFn: 'alphanumeric',
        cell: ({ row }) => (
            <div>
                <p className="font-semibold text-slate-900">{row.original.studentName}</p>
                <p className="text-[11px] text-slate-400">{row.original.studentEmail}</p>
            </div>
        ),
    }),
    columnHelper.accessor('studentId', {
        header: 'Student ID',
        sortFn: 'alphanumeric',
        cell: ({ getValue }) => (
            <span className="font-mono text-xs text-slate-600">{getValue()}</span>
        ),
    }),
    columnHelper.accessor('status', {
        header: 'Status',
        sortFn: 'text',
        cell: ({ getValue }) => <StatusBadge status={getValue()} />,
    }),
    columnHelper.accessor(
        (p) => (p.status === 'SUBMITTED' ? p.submittedAt : p.startedAt) ?? '',
        {
            id: 'activity',
            header: 'Activity',
            sortFn: 'datetime',
            cell: ({ row }) => {
                const p = row.original;
                return (
                    <span className="text-xs text-slate-500">
                        {p.status === 'SUBMITTED'
                            ? `Submitted ${formatTimestamp(p.submittedAt)}`
                            : `Started ${formatTimestamp(p.startedAt)}`}
                    </span>
                );
            },
        },
    ),
]);

export function AssessmentParticipantsPage() {
    const { assessmentId } = useParams();
    const { data: participants, isLoading, error } = useParticipants(assessmentId || '');

    const table = useDataGrid({
        data: participants ?? EMPTY_PARTICIPANTS,
        columns: participantColumns,
        getRowId: (p) => p.id,
        globalFilterFn: (row, _columnId, filterValue) => {
            const q = String(filterValue).trim().toLowerCase();
            if (!q) return true;
            const p = row.original;
            return (
                p.studentName.toLowerCase().includes(q) ||
                p.studentId.toLowerCase().includes(q) ||
                p.studentEmail.toLowerCase().includes(q)
            );
        },
    });

    if (isLoading) {
        return (
            <div className="flex items-center justify-center py-12">
                <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
            </div>
        );
    }

    if (error) {
        return (
            <div className="text-center py-12 space-y-2">
                <p className="text-sm text-slate-500">Failed to load participants</p>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <DataGrid.Search table={table}>
                    {({ value, onChange }) => (
                        <SearchInput
                            value={value}
                            onChange={onChange}
                            placeholder="Search participant by name or ID..."
                            className="w-full sm:w-80"
                        />
                    )}
                </DataGrid.Search>

                <Button
                    variant="outline"
                    size="sm"
                    className="text-xs border-slate-200 text-slate-700 gap-1.5 self-start sm:self-auto"
                    disabled
                >
                    <Download className="w-3.5 h-3.5" />
                    <span>Export Roster CSV</span>
                </Button>
            </div>

            <ShadcnDataGrid
                table={table}
                aria-label="Assessment participants"
                renderEmpty={() => (
                    <table.Subscribe source={table.atoms.globalFilter}>
                        {(globalFilter) => (
                            <EmptyState
                                icon={<Inbox className="w-6 h-6 text-slate-400" />}
                                title="No participants yet"
                                description={
                                    globalFilter
                                        ? 'No students match your filter.'
                                        : 'No students have started this assessment yet.'
                                }
                                className="border-0 rounded-none bg-transparent py-12"
                            />
                        )}
                    </table.Subscribe>
                )}
            />
        </div>
    );
}
