import * as React from 'react';
import { Link, useNavigate } from 'react-router';
import type { SortingState } from '@tanstack/react-table';
import {
    AlertCircle,
    BarChart3,
    CheckCircle,
    ChevronDown,
    ChevronUp,
    Download,
    Edit3,
    Eye,
    Filter,
    Inbox,
    List,
    Loader2,
    Plus,
    Search,
    Trash2,
    X,
} from 'lucide-react';
import { toast } from 'sonner';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';
import {
    createDataGridColumnHelper,
    DataGrid,
    DataGridPaginationBar,
    DataGridSelectAllCheckbox,
    DataGridSelectRowCheckbox,
    ShadcnDataGrid,
    useDataGrid,
    useUrlSyncedGridAtoms,
} from '@/components/shared/data-grid';
import { EmptyState } from '@/components/shared/EmptyState';
import { ErrorState } from '@/components/shared/ErrorState';
import { IntegrityDonutChart } from '@/components/shared/IntegrityDonutChart';
import { MetricCard } from '@/components/shared/MetricCard';
import { PageHeader } from '@/components/shared/PageHeader';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { SubmissionPacingChart } from '@/components/shared/SubmissionPacingChart';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
    useAssessments,
    useCloseAssessment,
    useDeleteAssessment,
    usePublishAssessment,
    useUnpublishAssessment,
} from '@/features/assessments/queries';
import type { Assessment } from '@/features/assessments/types';
import { cn } from '@/lib/utils';

const ITEMS_PER_PAGE = 6;
const EMPTY_ASSESSMENTS: Assessment[] = [];
const DEFAULT_SORTING: SortingState = [{ id: 'updatedAt', desc: true }];
const ALLOWED_SORT_IDS = ['updatedAt', 'title', 'status', 'joinCode'] as const;
const URL_FILTER_PARAMS = [
    { param: 'status', columnId: 'status' },
    { param: 'course', columnId: 'courseCode' },
] as const;

const STATUS_ORDER: Record<Assessment['status'], number> = {
    published: 0,
    draft: 1,
    closed: 2,
};

const columnHelper = createDataGridColumnHelper<Assessment>();

export function AssessmentsPage() {
    const navigate = useNavigate();

    /* ── Data ─────────────────────────────────────── */
    const {
        data: assessments,
        isLoading,
        error,
        refetch,
        isRefetching,
    } = useAssessments();
    const deleteMutation = useDeleteAssessment();
    const publishMutation = usePublishAssessment();
    const unpublishMutation = useUnpublishAssessment();
    const closeMutation = useCloseAssessment();

    /* ── Action State ─────────────────────────────── */
    const [deleteId, setDeleteId] = React.useState<string | null>(null);
    const [deleteOpen, setDeleteOpen] = React.useState(false);
    const [publishingId, setPublishingId] = React.useState<string | null>(null);
    const [isExporting, setIsExporting] = React.useState(false);

    /* ── URL-Synced External Atoms (App-owned slices) */
    const urlAtoms = useUrlSyncedGridAtoms({
        defaultPageSize: ITEMS_PER_PAGE,
        defaultSorting: DEFAULT_SORTING,
        allowedSortIds: ALLOWED_SORT_IDS,
        filterParams: URL_FILTER_PARAMS,
    });

    /* ── Action Handlers ──────────────────────────── */
    const handleDelete = React.useCallback((id: string) => {
        setDeleteId(id);
        setDeleteOpen(true);
    }, []);

    const handlePublish = React.useCallback(
        (id: string) => {
            setPublishingId(id);
            publishMutation.mutate(id, {
                onSuccess: () => {
                    setPublishingId(null);
                    toast.success('Assessment published successfully');
                },
                onError: () => {
                    setPublishingId(null);
                    toast.error('Failed to publish assessment');
                },
            });
        },
        [publishMutation],
    );

    const handleUnpublish = React.useCallback(
        (id: string) => {
            unpublishMutation.mutate(id, {
                onSuccess: () => {
                    toast.success('Assessment unpublished');
                },
                onError: () => {
                    toast.error('Failed to unpublish assessment');
                },
            });
        },
        [unpublishMutation],
    );

    const handleClose = React.useCallback(
        (id: string) => {
            closeMutation.mutate(id, {
                onSuccess: () => {
                    toast.success('Assessment closed');
                },
                onError: () => {
                    toast.error('Failed to close assessment');
                },
            });
        },
        [closeMutation],
    );

    const handleExport = () => {
        setIsExporting(true);
        setTimeout(() => {
            setIsExporting(false);
            toast.success('Summary exported successfully');
        }, 1500);
    };

    const columns = React.useMemo(
        () =>
            columnHelper.columns([
                columnHelper.display({
                    id: 'select',
                    enableSorting: false,
                    enableHiding: false,
                    header: ({ table }) => (
                        <DataGridSelectAllCheckbox
                            table={table}
                            ariaLabel="Select all assessments on this page"
                        />
                    ),
                    cell: ({ row }) => (
                        <DataGridSelectRowCheckbox
                            row={row}
                            ariaLabel={`Select ${row.original.title}`}
                        />
                    ),
                }),
                columnHelper.accessor('title', {
                    header: 'Assessment Details',
                    sortFn: 'alphanumeric',
                    cell: ({ row }) => {
                        const item = row.original;
                        return (
                            <div>
                                <p className="text-sm font-semibold text-slate-900">
                                    {item.title}
                                </p>
                                <p className="text-xs text-slate-500 mt-0.5">
                                    <span className="font-mono">{item.joinCode}</span>
                                    {' • '}
                                    {item.durationMinutes} Mins
                                </p>
                            </div>
                        );
                    },
                }),
                columnHelper.accessor('status', {
                    header: 'Status',
                    filterFn: 'equalsString',
                    sortFn: (rowA, rowB) =>
                        (STATUS_ORDER[rowA.original.status] ?? 0) -
                        (STATUS_ORDER[rowB.original.status] ?? 0),
                    cell: ({ getValue }) => {
                        const status = getValue();
                        return (
                            <StatusBadge
                                status={
                                    status === 'published'
                                        ? 'PUBLISHED'
                                        : status === 'draft'
                                          ? 'DRAFT'
                                          : 'CLOSED'
                                }
                            />
                        );
                    },
                }),
                columnHelper.accessor('joinCode', {
                    header: 'Join Code',
                    sortFn: 'alphanumeric',
                    cell: ({ getValue }) => {
                        const joinCode = getValue();
                        return (
                            <span
                                className={cn(
                                    'text-sm font-mono font-semibold',
                                    joinCode === 'Unassigned'
                                        ? 'text-slate-400'
                                        : 'text-slate-700',
                                )}
                            >
                                {joinCode === 'Unassigned' ? 'Unassigned' : joinCode}
                            </span>
                        );
                    },
                }),
                columnHelper.display({
                    id: 'submissions',
                    header: 'Submissions',
                    enableSorting: false,
                    cell: ({ row }) => {
                        const item = row.original;
                        if (item.status === 'draft') {
                            return (
                                <span className="text-sm text-slate-500">
                                    0 Submissions, Draft
                                </span>
                            );
                        }
                        const ratio = item.title.includes('Database')
                            ? '120/125'
                            : item.title.includes('Web Development')
                              ? '86/90'
                              : item.title.includes('Operating')
                                ? '64/64'
                                : item.title.includes('Discrete')
                                  ? '98/100'
                                  : item.title.includes('Computer')
                                    ? '52/55'
                                    : '0/0';
                        const pct = item.title.includes('Database')
                            ? 96
                            : item.title.includes('Web Development')
                              ? 95
                              : item.title.includes('Operating')
                                ? 100
                                : item.title.includes('Discrete')
                                  ? 98
                                  : item.title.includes('Computer')
                                    ? 94
                                    : 0;
                        return (
                            <div className="flex items-center gap-2">
                                <span className="text-sm text-slate-700">{ratio}</span>
                                <div className="w-16 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                    <div
                                        className="h-full rounded-full bg-emerald-500"
                                        style={{ width: `${pct}%` }}
                                    />
                                </div>
                                <span className="text-xs font-semibold text-emerald-600">
                                    {pct}%
                                </span>
                            </div>
                        );
                    },
                }),
                columnHelper.display({
                    id: 'avgScore',
                    header: 'Avg Score',
                    enableSorting: false,
                    cell: ({ row }) => {
                        const item = row.original;
                        const score = item.title.includes('Database')
                            ? '76%'
                            : item.title.includes('Web Development')
                              ? '68%'
                              : item.title.includes('Algorithms')
                                ? '—'
                                : item.title.includes('Operating')
                                  ? '82%'
                                  : item.title.includes('Discrete')
                                    ? '74%'
                                    : '79%';
                        return (
                            <span className="text-sm font-semibold text-slate-900">
                                {score}
                            </span>
                        );
                    },
                }),
                columnHelper.display({
                    id: 'actions',
                    header: 'Actions',
                    enableSorting: false,
                    meta: { align: 'right' },
                    cell: ({ row }) => {
                        const item = row.original;
                        const isPublishing =
                            publishingId === item.id && publishMutation.isPending;
                        return (
                            <div className="flex items-center justify-end gap-1">
                                <Button
                                    variant="outline"
                                    size="sm"
                                    className="h-7 px-2 text-xs gap-1 border-slate-200 text-slate-600 hover:text-emerald-700 hover:border-emerald-300"
                                    onClick={() => navigate(`/assessments/${item.id}`)}
                                >
                                    <Eye className="w-3 h-3" />
                                    <span className="hidden sm:inline">
                                        {item.status === 'draft' ? 'View' : 'Manage'}
                                    </span>
                                </Button>

                                {item.status === 'draft' && (
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        className="h-7 px-2 text-xs gap-1 border-slate-200 text-slate-600 hover:text-emerald-700 hover:border-emerald-300"
                                        onClick={() =>
                                            navigate(`/assessments/${item.id}/edit`)
                                        }
                                    >
                                        <Edit3 className="w-3 h-3" />
                                        <span className="hidden sm:inline">
                                            Edit Draft
                                        </span>
                                    </Button>
                                )}

                                {item.status === 'draft' && (
                                    <Button
                                        variant="ghost"
                                        size="icon-sm"
                                        className="h-7 w-7"
                                        onClick={() => handlePublish(item.id)}
                                        title="Publish"
                                        disabled={isPublishing}
                                    >
                                        {isPublishing ? (
                                            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-600" />
                                        ) : (
                                            <ChevronUp className="w-3.5 h-3.5 text-emerald-600" />
                                        )}
                                    </Button>
                                )}

                                {item.status === 'published' && (
                                    <Button
                                        variant="ghost"
                                        size="icon-sm"
                                        className="h-7 w-7"
                                        onClick={() => handleUnpublish(item.id)}
                                        title="Unpublish"
                                    >
                                        <ChevronDown className="w-3.5 h-3.5 text-amber-600" />
                                    </Button>
                                )}

                                {item.status === 'published' && (
                                    <Button
                                        variant="ghost"
                                        size="icon-sm"
                                        className="h-7 w-7"
                                        onClick={() => handleClose(item.id)}
                                        title="Close"
                                    >
                                        <X className="w-3.5 h-3.5 text-red-500" />
                                    </Button>
                                )}

                                <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    className="h-7 w-7"
                                    onClick={() =>
                                        navigate(`/assessments/${item.id}/analytics`)
                                    }
                                    title="Analytics"
                                >
                                    <BarChart3 className="w-3.5 h-3.5 text-slate-500" />
                                </Button>

                                <Button
                                    variant="ghost"
                                    size="icon-sm"
                                    className="h-7 w-7"
                                    onClick={() => handleDelete(item.id)}
                                    title="Delete"
                                >
                                    <Trash2 className="w-3.5 h-3.5 text-rose-500" />
                                </Button>
                            </div>
                        );
                    },
                }),
                // Hidden data-model columns for course filtering & recent sorting
                columnHelper.accessor((row) => row.courseCode ?? '', {
                    id: 'courseCode',
                    header: 'Course',
                    filterFn: 'includesString',
                }),
                columnHelper.accessor('updatedAt', {
                    id: 'updatedAt',
                    header: 'Updated',
                    sortFn: 'datetime',
                }),
            ]),
        [
            handleClose,
            handleDelete,
            handlePublish,
            handleUnpublish,
            navigate,
            publishMutation.isPending,
            publishingId,
        ],
    );

    const table = useDataGrid({
        data: assessments ?? EMPTY_ASSESSMENTS,
        columns,
        getRowId: (row) => row.id,
        atoms: urlAtoms,
        initialState: {
            columnVisibility: {
                courseCode: false,
                updatedAt: false,
            },
        },
        globalFilterFn: (row, _columnId, filterValue) => {
            const q = String(filterValue).trim().toLowerCase();
            if (!q) return true;
            return (
                row.original.title.toLowerCase().includes(q) ||
                row.original.joinCode.toLowerCase().includes(q)
            );
        },
    });

    const handleDeleteConfirm = () => {
        if (deleteId) {
            const targetId = deleteId;
            deleteMutation.mutate(targetId, {
                onSuccess: () => {
                    setDeleteOpen(false);
                    setDeleteId(null);
                    table.setRowSelection((old) => {
                        if (!old[targetId]) return old;
                        const next = { ...old };
                        delete next[targetId];
                        return next;
                    });
                },
            });
        }
    };

    /* ── Computed Counts ──────────────────────────── */
    const publishedCount =
        assessments?.filter((a) => a.status === 'published').length ?? 0;
    const draftCount =
        assessments?.filter((a) => a.status === 'draft').length ?? 0;
    const closedCount =
        assessments?.filter((a) => a.status === 'closed').length ?? 0;
    const totalCount = assessments?.length ?? 0;

    const tabs = [
        { label: 'All Assessments', value: 'all', count: totalCount },
        { label: 'Published', value: 'published', count: publishedCount },
        { label: 'Draft', value: 'draft', count: draftCount },
        { label: 'Closed', value: 'closed', count: closedCount },
    ];

    /* ── Loading State ────────────────────────────── */
    if (isLoading) {
        return (
            <div className="space-y-6">
                <div className="flex items-center gap-3">
                    <div className="h-8 bg-slate-200 rounded-lg w-48 animate-pulse" />
                    <div className="h-9 bg-slate-200 rounded w-32 animate-pulse" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {Array.from({ length: 4 }).map((_, i) => (
                        <div
                            key={i}
                            className="p-5 rounded-xl border border-slate-200 bg-white space-y-3"
                        >
                            <div className="h-4 bg-slate-200 rounded w-24 animate-pulse" />
                            <div className="flex items-baseline gap-2">
                                <div className="h-8 bg-slate-200 rounded w-16 animate-pulse" />
                                <div className="h-3 bg-slate-200 rounded w-20 animate-pulse" />
                            </div>
                            <div className="h-3 bg-slate-200 rounded w-28 animate-pulse" />
                        </div>
                    ))}
                </div>
                <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
                    <div className="flex items-center justify-between px-6 py-3 border-b border-slate-100">
                        <div className="h-5 bg-slate-200 rounded w-32 animate-pulse" />
                        <div className="h-8 bg-slate-200 rounded w-24 animate-pulse" />
                    </div>
                    {Array.from({ length: 6 }).map((_, i) => (
                        <div
                            key={i}
                            className="flex items-center justify-between py-3 px-6 border-b border-slate-50"
                        >
                            <div className="flex items-center gap-3">
                                <div className="w-4 h-4 bg-slate-200 rounded animate-pulse" />
                                <div className="space-y-1.5">
                                    <div className="h-4 bg-slate-200 rounded w-48 animate-pulse" />
                                    <div className="h-3 bg-slate-200 rounded w-32 animate-pulse" />
                                </div>
                            </div>
                            <div className="flex items-center gap-3">
                                <div className="h-4 bg-slate-200 rounded w-12 animate-pulse" />
                                <div className="h-4 bg-slate-200 rounded w-16 animate-pulse" />
                                <div className="h-7 bg-slate-200 rounded w-16 animate-pulse" />
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        );
    }

    /* ── Error State ──────────────────────────────── */
    if (error) {
        return (
            <ErrorState
                title="Failed to load assessments"
                message="We couldn't fetch your assessments. Please check your connection and try again."
                onRetry={() => refetch()}
            />
        );
    }

    return (
        <div className="space-y-6">
            {/* ── Page Header ─────────────────────────── */}
            <PageHeader
                title="Assessments"
                description="Manage, organize, and monitor your assessments across courses and cohorts."
                contextLabel="ACADEMIC TERM 2024-2025"
                contextDescription="Department of Computer Science"
                actions={
                    <>
                        <Button
                            variant="outline"
                            className="gap-2 text-emerald-700 border-emerald-300 hover:bg-emerald-50"
                            onClick={handleExport}
                            disabled={isExporting}
                        >
                            {isExporting ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                                <Download className="w-4 h-4" />
                            )}
                            <span className="hidden sm:inline">
                                {isExporting ? 'Exporting...' : 'Export Summary'}
                            </span>
                        </Button>
                        <Link to="/assessments/new">
                            <Button className="bg-emerald-700 hover:bg-emerald-800 text-white gap-2 shadow-xs">
                                <Plus className="w-4 h-4" />
                                <span>Create Assessment</span>
                            </Button>
                        </Link>
                    </>
                }
            />

            {/* ── Key Metrics ──────────────────────────── */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <MetricCard
                    title="ACTIVE PUBLISHED"
                    value={String(publishedCount)}
                    subtext={`${publishedCount > 0 ? '+3 this term' : 'No new this term'}`}
                    trend={
                        publishedCount > 0
                            ? { value: '+3 this term', positive: true }
                            : undefined
                    }
                    icon={<CheckCircle className="w-4 h-4" />}
                    iconColor="text-emerald-700"
                    iconBg="bg-emerald-50"
                    progressValue={publishedCount > 0 ? 96 : 0}
                    progressColor="text-emerald-600"
                />
                <MetricCard
                    title="PENDING SUBMISSIONS"
                    value="270"
                    subtext="across 4 cohorts"
                    icon={<AlertCircle className="w-4 h-4" />}
                    iconColor="text-slate-500"
                    iconBg="bg-slate-50"
                    progressValue={78}
                    progressColor="text-blue-600"
                />
                <MetricCard
                    title="OVERALL AVG SCORE"
                    value="76.4%"
                    subtext="+2.8%"
                    trend={{ value: '+2.8%', positive: true }}
                    icon={<BarChart3 className="w-4 h-4" />}
                    iconColor="text-emerald-700"
                    iconBg="bg-emerald-50"
                    progressValue={76}
                    progressColor="text-emerald-600"
                />
                <MetricCard
                    title="DRAFTS IN PROGRESS"
                    value={String(draftCount)}
                    subtext={`${draftCount > 0 ? '2 awaiting review' : 'No drafts'}`}
                    icon={<List className="w-4 h-4" />}
                    iconColor="text-slate-500"
                    iconBg="bg-slate-50"
                    progressValue={draftCount > 0 ? 30 : 0}
                    progressColor="text-slate-400"
                />
            </div>

            {/* ── Main Data Table Section ──────────────── */}
            <Card className="bg-white border-slate-200/80 shadow-xs">
                <CardContent className="p-0">
                    {/* Tabs & Bulk Actions */}
                    <div className="flex items-center justify-between px-6 pt-5 pb-3 border-b border-slate-100">
                        <table.Subscribe
                            source={table.atoms.columnFilters}
                            selector={(filters) => {
                                const match = filters.find((f) => f.id === 'status');
                                return typeof match?.value === 'string'
                                    ? match.value
                                    : 'all';
                            }}
                        >
                            {(activeTab) => (
                                <Tabs
                                    value={activeTab}
                                    onValueChange={(val) =>
                                        table
                                            .getColumn('status')
                                            ?.setFilterValue(
                                                val === 'all' ? undefined : val,
                                            )
                                    }
                                >
                                    <TabsList className="bg-transparent p-0 h-auto gap-1">
                                        {tabs.map((tab) => (
                                            <TabsTrigger
                                                key={tab.value}
                                                value={tab.value}
                                                className={cn(
                                                    'px-3 py-1.5 text-xs font-semibold rounded-md transition-all data-[state=active]:bg-emerald-100 data-[state=active]:text-emerald-800 text-slate-600',
                                                )}
                                            >
                                                {tab.label}{' '}
                                                <span
                                                    className={cn(
                                                        'ml-1 text-[10px]',
                                                        activeTab === tab.value
                                                            ? 'text-emerald-700'
                                                            : 'text-slate-400',
                                                    )}
                                                >
                                                    ({tab.count})
                                                </span>
                                            </TabsTrigger>
                                        ))}
                                    </TabsList>
                                </Tabs>
                            )}
                        </table.Subscribe>

                        <DataGrid.SelectionSummary table={table}>
                            {({ selectedCount }) => {
                                const someSelected = selectedCount > 0;
                                return (
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        disabled={!someSelected}
                                        className={cn(
                                            'text-xs gap-1.5',
                                            someSelected
                                                ? 'bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100'
                                                : 'text-slate-400 border-slate-200 cursor-not-allowed',
                                        )}
                                    >
                                        <Filter className="w-3.5 h-3.5" />
                                        Bulk Actions ({selectedCount})
                                    </Button>
                                );
                            }}
                        </DataGrid.SelectionSummary>
                    </div>

                    {/* Search, Course Filter & Sort Bar */}
                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3 px-6 py-3 border-b border-slate-100">
                        <DataGrid.Search table={table}>
                            {({ value, onChange }) => (
                                <div className="relative flex-1 w-full sm:w-auto">
                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" />
                                    <input
                                        type="text"
                                        placeholder="Filter by title, course code, or cohort..."
                                        value={value}
                                        onChange={(e) => onChange(e.target.value)}
                                        className="pl-9 pr-4 py-2 h-9 w-full sm:w-72 text-sm bg-white border border-slate-200 rounded-lg focus-visible:border-emerald-600 focus-visible:ring-emerald-500/20 outline-none transition-all"
                                    />
                                </div>
                            )}
                        </DataGrid.Search>

                        <table.Subscribe
                            source={table.atoms.columnFilters}
                            selector={(filters) => {
                                const match = filters.find(
                                    (f) => f.id === 'courseCode',
                                );
                                return typeof match?.value === 'string'
                                    ? match.value
                                    : 'all';
                            }}
                        >
                            {(courseFilter) => (
                                <Select
                                    value={courseFilter}
                                    onValueChange={(val) =>
                                        table
                                            .getColumn('courseCode')
                                            ?.setFilterValue(
                                                val === 'all' ? undefined : val,
                                            )
                                    }
                                >
                                    <SelectTrigger className="h-9 w-[140px] text-xs border-slate-200">
                                        <SelectValue placeholder="Course: All Courses" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="all">
                                            Course: All Courses
                                        </SelectItem>
                                        <SelectItem value="CS">CS Courses</SelectItem>
                                        <SelectItem value="SWE">SWE Courses</SelectItem>
                                        <SelectItem value="MATH">
                                            MATH Courses
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                            )}
                        </table.Subscribe>

                        <table.Subscribe
                            source={table.atoms.sorting}
                            selector={(sorting) => {
                                const primary = sorting[0];
                                if (!primary) return 'recent';
                                if (primary.id === 'title' && !primary.desc) {
                                    return 'name';
                                }
                                if (primary.id === 'status' && !primary.desc) {
                                    return 'status';
                                }
                                return 'recent';
                            }}
                        >
                            {(sortBy) => (
                                <Select
                                    value={sortBy}
                                    onValueChange={(val) => {
                                        if (val === 'name') {
                                            table.setSorting([
                                                { id: 'title', desc: false },
                                            ]);
                                        } else if (val === 'status') {
                                            table.setSorting([
                                                { id: 'status', desc: false },
                                            ]);
                                        } else {
                                            table.setSorting(DEFAULT_SORTING);
                                        }
                                    }}
                                >
                                    <SelectTrigger className="h-9 w-[140px] text-xs border-slate-200">
                                        <SelectValue placeholder="Sort by: Recently Updated" />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="recent">
                                            Sort by: Recently Updated
                                        </SelectItem>
                                        <SelectItem value="name">
                                            Sort by: Name
                                        </SelectItem>
                                        <SelectItem value="status">
                                            Sort by: Status
                                        </SelectItem>
                                    </SelectContent>
                                </Select>
                            )}
                        </table.Subscribe>
                    </div>

                    {/* DataGrid + Pagination */}
                    <ShadcnDataGrid
                        table={table}
                        embedded
                        aria-label="Assessments"
                        renderEmpty={() => (
                            <table.Subscribe
                                selector={(s) => ({
                                    globalFilter: s.globalFilter,
                                    columnFilters: s.columnFilters,
                                })}
                            >
                                {({ globalFilter, columnFilters }) => (
                                    <EmptyState
                                        icon={
                                            <Inbox className="w-6 h-6 text-slate-400" />
                                        }
                                        title="No assessments found"
                                        description={
                                            globalFilter || columnFilters.length > 0
                                                ? 'No assessments match your current filters. Try adjusting your search or filters.'
                                                : 'No assessments available yet. Create your first assessment to get started.'
                                        }
                                        actionLabel="Create Assessment"
                                        onAction={() => navigate('/assessments/new')}
                                        className="border-0 rounded-none bg-transparent py-12"
                                    />
                                )}
                            </table.Subscribe>
                        )}
                    />

                    <DataGridPaginationBar
                        table={table}
                        itemLabel="assessments"
                        isRefetching={isRefetching}
                        onPageChange={() =>
                            window.scrollTo({ top: 0, behavior: 'smooth' })
                        }
                    />
                </CardContent>
            </Card>

            {/* ── Bottom Section - Insights ────────────── */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <Card className="bg-white border-slate-200/80 shadow-xs">
                    <CardContent className="p-5">
                        <div className="flex items-center justify-between mb-4">
                            <div>
                                <h3 className="text-sm font-bold text-slate-900">
                                    Submission Pacing
                                </h3>
                                <p className="text-xs text-slate-500">
                                    Last 7 days response volume
                                </p>
                            </div>
                        </div>
                        <SubmissionPacingChart />
                        <div className="flex items-center justify-between mt-2">
                            <span className="text-xs text-slate-500">
                                Peak: Wednesday (89 completions)
                            </span>
                            <span className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer">
                                View detailed metrics
                            </span>
                        </div>
                    </CardContent>
                </Card>

                <Card className="bg-white border-slate-200/80 shadow-xs">
                    <CardContent className="p-5">
                        <div className="flex items-center justify-between mb-4">
                            <div>
                                <h3 className="text-sm font-bold text-slate-900">
                                    Integrity & Proctoring
                                </h3>
                                <p className="text-xs text-slate-500">
                                    Automated flagging across 6 cohorts
                                </p>
                            </div>
                        </div>
                        <IntegrityDonutChart />
                        <div className="flex items-center justify-between mt-2">
                            <span className="text-xs text-slate-500">
                                No flags raised this term
                            </span>
                            <span className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer">
                                View detailed metrics
                            </span>
                        </div>
                    </CardContent>
                </Card>
            </div>

            {/* ── Delete Confirmation Dialog ───────────── */}
            <ConfirmDialog
                open={deleteOpen}
                onOpenChange={setDeleteOpen}
                title="Delete Assessment"
                description="Are you sure you want to delete this assessment? This action cannot be undone and all associated data will be permanently removed."
                confirmLabel="Delete"
                variant="destructive"
                onConfirm={handleDeleteConfirm}
                isLoading={deleteMutation.isPending}
            />
        </div>
    );
}