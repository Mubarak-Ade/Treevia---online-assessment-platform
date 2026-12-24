import * as React from 'react';
import { useNavigate } from 'react-router';
import {
    Plus,
    ArrowRight,
    Eye,
    Pencil,
    BarChart3,
    Users,
    CheckCircle,
    TrendingUp,
    FileText,
    Activity,
} from 'lucide-react';
import { LoadingSkeleton } from '@/components/shared/LoadingSkeleton';
import { ErrorState } from '@/components/shared/ErrorState';
import { Badge } from '@/components/ui/badge';
import { MetricCard as SharedMetricCard } from '@/components/shared/MetricCard';
import {
    createDataGridColumnHelper,
    ShadcnDataGrid,
} from '@/components/shared/data-grid';
import { useAuth } from '@/features/auth/auth.hook';
import { useAssessments, useDashboardStats } from '@/features/assessments/queries';
import { formatDistance } from 'date-fns';

interface DashboardAssessmentRow {
    id: string;
    name: string;
    status: string;
    joinCode: string;
    submissions: number;
    updatedAt: string;
}

const EMPTY_DASHBOARD_ROWS: DashboardAssessmentRow[] = [];
const dashboardColumnHelper = createDataGridColumnHelper<DashboardAssessmentRow>();

const dashboardColumns = dashboardColumnHelper.columns([
    dashboardColumnHelper.accessor('name', {
        header: 'Name',
        sortFn: 'alphanumeric',
        cell: ({ getValue }) => (
            <span className="text-xs font-medium text-slate-900">{getValue()}</span>
        ),
    }),
    dashboardColumnHelper.accessor('status', {
        header: 'Status',
        sortFn: 'text',
        cell: ({ getValue }) => <StatusBadge status={getValue()} />,
    }),
    dashboardColumnHelper.accessor('joinCode', {
        header: 'Join Code',
        sortFn: 'alphanumeric',
        cell: ({ getValue }) => (
            <span className="font-mono text-xs font-semibold text-slate-700 bg-slate-50 px-2 py-0.5 rounded">
                {getValue()}
            </span>
        ),
    }),
    dashboardColumnHelper.accessor('submissions', {
        header: 'Submissions',
        sortFn: 'basic',
        cell: ({ getValue }) => (
            <span className="text-sm text-slate-700">{getValue()}</span>
        ),
    }),
    dashboardColumnHelper.accessor('updatedAt', {
        header: 'Updated',
        enableSorting: false,
        cell: ({ getValue }) => (
            <span className="text-sm text-slate-500">
                {formatDistance(new Date(getValue()), Date.now(), { addSuffix: true })}
            </span>
        ),
    }),
    dashboardColumnHelper.display({
        id: 'actions',
        header: 'Action',
        meta: { align: 'center' },
        cell: ({ row }) => (
            <ActionButton item={row.original} assessmentId={row.original.id} />
        ),
    }),
]);

export function DashboardPage() {
    const navigate = useNavigate();
    const { user } = useAuth();
    const {
        data: assessments,
        isLoading: assessmentsLoading,
        error: assessmentsError,
        refetch: refetchAssessments,
    } = useAssessments();
    const {
        data: stats,
        isLoading: statsLoading,
        error: statsError,
        refetch: refetchStats,
    } = useDashboardStats();

    const isLoading = assessmentsLoading || statsLoading;
    const error = assessmentsError || statsError;

    const recentActivity = React.useMemo(() => {
        return (stats?.recentAttempts ?? []).slice(0, 5).map((attempt) => ({
            id: attempt.id,
            color: attempt.status === 'GRADED' ? 'green' : 'gray',
            text:
                attempt.status === 'GRADED'
                    ? `${attempt.studentName} submitted ${attempt.assessmentTitle}${
                          attempt.percentage !== null ? ` (${attempt.percentage}%)` : ''
                      }`
                    : `${attempt.studentName} started ${attempt.assessmentTitle}`,
            time: formatDistance(
                new Date(attempt.submittedAt ?? attempt.createdAt),
                Date.now(),
                { addSuffix: true },
            ),
            assessmentId: attempt.assessmentId,
            graded: attempt.status === 'GRADED',
        }));
    }, [stats]);

    const tableData = React.useMemo<DashboardAssessmentRow[]>(() => {
        if (!assessments) return EMPTY_DASHBOARD_ROWS;
        return [...assessments]
            .sort(
                (a, b) =>
                    new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
            )
            .map((assessment) => ({
                id: assessment.id,
                name: assessment.title,
                status: assessment.status,
                joinCode: assessment.joinCode,
                submissions: stats?.countsByAssessment[assessment.id]?.submissions ?? 0,
                updatedAt: String(assessment.updatedAt),
            }));
    }, [assessments, stats]);

    if (isLoading) {
        return <LoadingSkeleton type="metric" count={4} />;
    }

    if (error) {
        return (
            <ErrorState
                title="Failed to load dashboard"
                message="We couldn't fetch your dashboard data. Please try again."
                onRetry={() => {
                    void refetchAssessments();
                    void refetchStats();
                }}
            />
        );
    }

    const totalAssessments = stats?.totalAssessments ?? assessments?.length ?? 0;
    const totalParticipants = stats?.totalParticipants ?? 0;
    const totalSubmissions = stats?.totalSubmissions ?? 0;
    const averageScore =
        stats?.averageScore !== null && stats?.averageScore !== undefined
            ? `${stats.averageScore}%`
            : '—';

    return (
        <div className="space-y-8">
            {/* Welcome Section */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
                        Welcome back, {user?.name || 'Educator'}
                    </h1>
                    <p className="text-sm text-slate-500 mt-1">
                        Here's what's happening with your assessments.
                    </p>
                </div>
                <button
                    onClick={() => navigate('/assessments/new')}
                    className="inline-flex items-center gap-1.5 bg-emerald-800 hover:bg-emerald-900 text-white text-sm font-semibold px-4 py-2 rounded-lg shadow-xs transition-colors"
                >
                    <Plus className="w-4 h-4" />
                    <span>+ Create Assessment</span>
                </button>
            </div>

            {/* Summary Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <SharedMetricCard
                    title="Total Assessments"
                    value={String(totalAssessments)}
                    subtext="Across your account"
                    icon={<FileText className="w-4 h-4" />}
                />
                <SharedMetricCard
                    title="Total Participants"
                    value={totalParticipants.toLocaleString()}
                    subtext="Attempts started"
                    icon={<Users className="w-4 h-4" />}
                />
                <SharedMetricCard
                    title="Total Submissions"
                    value={totalSubmissions.toLocaleString()}
                    subtext="Graded submissions"
                    icon={<CheckCircle className="w-4 h-4" />}
                />
                <SharedMetricCard
                    title="Average Score"
                    value={averageScore}
                    subtext="Across graded submissions"
                    icon={<TrendingUp className="w-4 h-4" />}
                />
            </div>

            {/* Main Content Area: Table + Sidebar */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Recent Assessments Table (2/3) */}
                <div className="lg:col-span-2 bg-white rounded-2xl shadow-2xl border border-slate-100 overflow-hidden">
                    {/* Table Header */}
                    <div className="flex items-center justify-between border-b p-6 pb-4">
                        <h2 className="text-base font-bold text-slate-900">
                            Recent Assessments
                        </h2>
                        <button
                            onClick={() => navigate('/assessments')}
                            className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 flex items-center gap-1"
                        >
                            <span>View all</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                    </div>

                    {/* Table */}
                    <ShadcnDataGrid
                        data={tableData}
                        columns={dashboardColumns}
                        getRowId={(item) => item.id}
                        embedded
                        aria-label="Recent assessments"
                        renderEmpty={() => (
                            <p className="py-8 text-center text-sm text-slate-500">
                                No assessments created yet.
                            </p>
                        )}
                    />
                </div>

                {/* Right Sidebar: Recent Activity (1/3) */}
                <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
                    <div className="p-6 pb-4">
                        <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                            <Activity className="w-4 h-4 text-slate-600" />
                            Recent Activity
                        </h2>
                    </div>
                    {recentActivity.length === 0 ? (
                        <p className="px-6 pb-6 text-xs text-slate-500">
                            No recent attempt activity yet.
                        </p>
                    ) : (
                        <div className="divide-y divide-slate-100">
                            {recentActivity.map((item) => (
                                <div
                                    key={item.id}
                                    className="p-4 hover:bg-slate-50/50 transition-colors"
                                >
                                    <div className="flex items-start gap-3">
                                        <div
                                            className={`w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${
                                                item.color === 'green'
                                                    ? 'bg-emerald-500'
                                                    : 'bg-slate-300'
                                            }`}
                                        />
                                        <div className="flex-1 min-w-0">
                                            <p className="text-xs text-slate-800 leading-relaxed">
                                                {item.text}
                                            </p>
                                            <div className="flex items-center gap-2 mt-1.5">
                                                <span className="text-[11px] text-slate-400">
                                                    {item.time}
                                                </span>
                                                <button
                                                    onClick={() =>
                                                        navigate(
                                                            item.graded
                                                                ? `/assessments/${item.assessmentId}/results`
                                                                : `/assessments/${item.assessmentId}`,
                                                        )
                                                    }
                                                    className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-800"
                                                >
                                                    {item.graded ? 'View results →' : 'View →'}
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

function StatusBadge({ status }: { status: string }) {
    const labels: Record<string, string> = {
        draft: 'Draft',
        published: 'Published',
        closed: 'Closed',
    };
    const styles: Record<string, string> = {
        published: 'bg-emerald-50 text-emerald-700 border-emerald-200',
        draft: 'bg-slate-50 text-slate-700 border-slate-200',
        closed: 'bg-slate-100 text-slate-600 border-slate-200',
    };

    return (
        <Badge
            variant="outline"
            className={`text-[11px] font-semibold border ${styles[status] || styles.draft}`}
        >
            {labels[status] || status}
        </Badge>
    );
}

function ActionButton({ item, assessmentId }: { item: { status: string }; assessmentId: string }) {
    const navigate = useNavigate();
    const Icon = item.status === 'closed' ? BarChart3 : item.status === 'draft' ? Pencil : Eye;
    const label =
        item.status === 'closed' ? 'View Results' : item.status === 'draft' ? 'Edit' : 'View';

    const handleClick = () => {
        if (item.status === 'draft') {
            navigate(`/assessments/${assessmentId}/builder`);
        } else if (item.status === 'closed') {
            navigate(`/assessments/${assessmentId}/results`);
        } else {
            navigate(`/assessments/${assessmentId}`);
        }
    };

    return (
        <button onClick={handleClick} className="inline-flex items-center gap-1 text-xs text-emerald-700 hover:text-emerald-800 transition-colors">
            <Icon className="w-3.5 h-3.5" />
            <span>{label}</span>
        </button>
    );
}
