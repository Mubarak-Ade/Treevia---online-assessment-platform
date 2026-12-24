import { useParams } from 'react-router';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import {
    createDataGridColumnHelper,
    ShadcnDataGrid,
    type DataGridClassNames,
} from '@/components/shared/data-grid';
import { ErrorState } from '@/components/shared/ErrorState';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { useAssessmentAnalytics } from '@/features/assessments/queries';
import type { QuestionPerformance } from '@/features/assessments/assessment.api';

const analyticsGridClassNames: DataGridClassNames = {
    root: 'w-full overflow-hidden',
    scrollContainer: 'overflow-x-auto',
    table: 'w-full text-xs text-left',
    thead: 'bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider',
    th: 'py-2.5 px-3',
    sortButton:
        'inline-flex items-center gap-1.5 font-semibold uppercase tracking-wider text-slate-600 hover:text-slate-900 transition-colors cursor-pointer select-none',
    tbody: 'divide-y divide-slate-100 text-slate-700',
    row: 'hover:bg-slate-50/50',
    td: 'py-3 px-3',
};

const columnHelper = createDataGridColumnHelper<QuestionPerformance>();

const questionColumns = columnHelper.columns([
    columnHelper.accessor('qNum', {
        header: 'Question',
        sortFn: 'alphanumeric',
        cell: ({ row }) => (
            <div>
                <span className="font-bold text-slate-900">{row.original.qNum}</span>
                <p className="text-[11px] text-slate-400 max-w-[240px] truncate">
                    {row.original.questionText}
                </p>
            </div>
        ),
    }),
    columnHelper.accessor('questionType', {
        header: 'Type',
        sortFn: 'text',
        cell: ({ getValue }) => (
            <span>{getValue() === 'TRUE_FALSE' ? 'True/False' : 'MCQ'}</span>
        ),
    }),
    columnHelper.accessor('correctRate', {
        header: 'Accuracy Rate',
        sortFn: 'basic',
        cell: ({ getValue }) => {
            const rate = getValue();
            return (
                <div className="flex items-center gap-2">
                    <span className="font-semibold">{rate}%</span>
                    <div className="w-16 bg-slate-100 h-1.5 rounded-full overflow-hidden">
                        <div
                            className={
                                rate < 50
                                    ? 'bg-amber-500 h-full'
                                    : 'bg-emerald-600 h-full'
                            }
                            style={{ width: `${rate}%` }}
                        />
                    </div>
                </div>
            );
        },
    }),
    columnHelper.accessor('correctCount', {
        header: 'Correct',
        sortFn: 'basic',
        cell: ({ row }) => (
            <span className="font-mono text-slate-600">
                {row.original.correctCount} / {row.original.totalGraded}
            </span>
        ),
    }),
    columnHelper.accessor('flag', {
        header: 'Status',
        sortFn: 'text',
        cell: ({ getValue }) => {
            const flag = getValue();
            const style =
                flag === 'Needs Review'
                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                    : flag === 'No Data'
                      ? 'bg-slate-50 text-slate-600 border border-slate-200'
                      : 'bg-emerald-50 text-emerald-800 border border-emerald-200';
            return (
                <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${style}`}>
                    {flag}
                </span>
            );
        },
    }),
]);

export function AssessmentAnalyticsPage() {
    const { assessmentId = '' } = useParams();
    const { data: analytics, isLoading, error, refetch } = useAssessmentAnalytics(assessmentId);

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
                title="Failed to load analytics"
                message={error.message || "We couldn't fetch analytics for this assessment."}
                onRetry={() => refetch()}
            />
        );
    }

    if (!analytics) return null;

    const questions = analytics.questions;
    const maxPct = Math.max(...analytics.distribution.map((bucket) => bucket.pct), 1);
    const lowestQuestion =
        analytics.totalGraded > 0 && questions.length > 0
            ? questions.reduce((lowest, question) =>
                  question.correctRate < lowest.correctRate ? question : lowest,
              )
            : null;

    return (
        <div className="space-y-6">
            {/* Score Distribution Chart Preview */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <Card className="lg:col-span-7 bg-white border-slate-200/80 shadow-2xs">
                    <CardContent className="p-6">
                        <div className="flex items-center justify-between mb-4">
                            <div>
                                <h3 className="text-base font-bold text-slate-900">
                                    Score Distribution
                                </h3>
                                <p className="text-xs text-slate-500">
                                    Distribution across {analytics.totalGraded} graded attempt
                                    {analytics.totalGraded === 1 ? '' : 's'}
                                </p>
                            </div>
                            <Badge variant="outline" className="bg-emerald-50 text-emerald-800 text-xs">
                                Pass rate {analytics.passRate}%
                            </Badge>
                        </div>

                        {/* Bar Distribution Graphic */}
                        <div className="space-y-3 pt-2">
                            {analytics.distribution.map((bucket) => (
                                <div key={bucket.range} className="space-y-1">
                                    <div className="flex justify-between text-xs font-semibold text-slate-700">
                                        <span>{bucket.range}</span>
                                        <span>
                                            {bucket.count} student{bucket.count === 1 ? '' : 's'} ({bucket.pct}%)
                                        </span>
                                    </div>
                                    <div className="w-full bg-slate-100 h-3 rounded-full overflow-hidden">
                                        <div
                                            className="bg-emerald-600 h-full rounded-full transition-all duration-500"
                                            style={{
                                                width:
                                                    bucket.count > 0
                                                        ? `${Math.max(4, (bucket.pct / maxPct) * 100)}%`
                                                        : '0%',
                                            }}
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>
                    </CardContent>
                </Card>

                {/* Question Diagnostics Callout */}
                <Card className="lg:col-span-5 bg-white border-slate-200/80 shadow-2xs">
                    <CardContent className="p-6 space-y-4">
                        <h3 className="text-base font-bold text-slate-900">
                            Key Psychometric Insights
                        </h3>

                        {analytics.totalGraded === 0 ? (
                            <p className="text-xs text-slate-500 leading-relaxed">
                                No graded submissions yet. Distribution and item analysis will
                                appear here once students submit this assessment.
                            </p>
                        ) : (
                            <>
                                <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200/60 flex items-start gap-3">
                                    <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 flex-shrink-0" />
                                    <div>
                                        <h4 className="text-xs font-bold text-emerald-900">
                                            Cohort Performance
                                        </h4>
                                        <p className="text-[11px] text-emerald-800 mt-0.5 leading-relaxed">
                                            Average score {analytics.averageScore}% (highest{' '}
                                            {analytics.highestScore}%, lowest {analytics.lowestScore}%).
                                            {analytics.passRate}% of graded attempts scored 50% or
                                            higher.
                                        </p>
                                    </div>
                                </div>

                                {lowestQuestion && (
                                    <div
                                        className={`p-3.5 rounded-xl border flex items-start gap-3 ${
                                            lowestQuestion.correctRate < 60
                                                ? 'bg-amber-50/70 border-amber-200/60'
                                                : 'bg-emerald-50/70 border-emerald-200/60'
                                        }`}
                                    >
                                        {lowestQuestion.correctRate < 60 ? (
                                            <AlertCircle className="w-4 h-4 text-amber-700 mt-0.5 flex-shrink-0" />
                                        ) : (
                                            <CheckCircle2 className="w-4 h-4 text-emerald-700 mt-0.5 flex-shrink-0" />
                                        )}
                                        <div>
                                            <h4
                                                className={`text-xs font-bold ${
                                                    lowestQuestion.correctRate < 60
                                                        ? 'text-amber-900'
                                                        : 'text-emerald-900'
                                                }`}
                                            >
                                                {lowestQuestion.correctRate < 60
                                                    ? `${lowestQuestion.qNum} Needs Review`
                                                    : `${lowestQuestion.qNum} Lowest-Scoring Item`}
                                            </h4>
                                            <p
                                                className={`text-[11px] mt-0.5 leading-relaxed ${
                                                    lowestQuestion.correctRate < 60
                                                        ? 'text-amber-800'
                                                        : 'text-emerald-800'
                                                }`}
                                            >
                                                {lowestQuestion.correctRate}% accuracy —{' '}
                                                {lowestQuestion.correctCount} of{' '}
                                                {lowestQuestion.totalGraded} graded attempt
                                                {lowestQuestion.totalGraded === 1 ? '' : 's'} answered
                                                correctly.
                                            </p>
                                        </div>
                                    </div>
                                )}
                            </>
                        )}
                    </CardContent>
                </Card>
            </div>

            {/* Item Analysis Breakdown Table */}
            <Card className="bg-white border-slate-200/80 shadow-2xs">
                <CardContent className="p-6">
                    <h3 className="text-base font-bold text-slate-900 mb-1">
                        Item Analysis & Question Difficulty
                    </h3>
                    <p className="text-xs text-slate-500 mb-4">
                        Granular breakdown of cohort performance per question
                    </p>

                    <ShadcnDataGrid
                        data={questions}
                        columns={questionColumns}
                        getRowId={(q) => q.questionId}
                        aria-label="Item analysis and question difficulty"
                        classNames={analyticsGridClassNames}
                    />
                </CardContent>
            </Card>
        </div>
    );
}
