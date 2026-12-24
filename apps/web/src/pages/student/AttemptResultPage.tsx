import { useParams, Link } from 'react-router';
import { Award, Loader2, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAttemptResult } from '@/features/attempts/queries';
import { attemptStore } from '@/features/attempts/store';

function formatDuration(ms: number): string {
    const totalSeconds = Math.max(0, Math.floor(ms / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    if (minutes === 0) return `${seconds} seconds`;
    return `${minutes} minute${minutes === 1 ? '' : 's'} ${seconds} second${seconds === 1 ? '' : 's'}`;
}

export function AttemptResultPage() {
    const { attemptId = '' } = useParams();
    const { data: result, isLoading, error } = useAttemptResult(attemptId);

    const clearAttemptToken = () => {
        attemptStore.getState().clearToken();
    };

    if (isLoading) {
        return (
            <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-sm p-8 sm:p-10 flex flex-col items-center gap-4">
                <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
                <p className="text-sm text-slate-500">Loading your result...</p>
            </div>
        );
    }

    if (error || !result) {
        return (
            <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-sm p-8 sm:p-10 text-center space-y-5">
                <div className="mx-auto w-12 h-12 rounded-2xl bg-amber-100/70 flex items-center justify-center">
                    <AlertCircle className="w-6 h-6 text-amber-700" />
                </div>
                <div className="space-y-2">
                    <h1 className="text-xl font-bold tracking-tight text-slate-900">
                        Result Unavailable
                    </h1>
                    <p className="text-sm text-slate-500">
                        {error?.message || 'We could not load this attempt result. The attempt may be expired or the link is invalid.'}
                    </p>
                </div>
                <Link to="/join" onClick={clearAttemptToken}>
                    <Button variant="outline" className="w-full border-slate-300 text-slate-700 text-xs">
                        Return to Portal
                    </Button>
                </Link>
            </div>
        );
    }

    return (
        <div className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-sm p-8 sm:p-10 space-y-6">
            <div className="text-center space-y-2">
                <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center mx-auto shadow-xs">
                    <Award className="w-6 h-6 text-emerald-700" />
                </div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                    Your Results
                </h1>
                <p className="text-xs text-slate-500">
                    {result.assessmentTitle}
                </p>
            </div>

            {/* Score Big Display */}
            <div className="p-6 rounded-2xl bg-gradient-to-b from-emerald-50 to-emerald-100/40 border border-emerald-200 text-center space-y-2">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                    Final Grade — {result.letterGrade}
                </span>
                <div className="text-5xl font-extrabold text-emerald-900">
                    {result.percentage}%
                </div>
                <p className="text-xs font-semibold text-emerald-700">
                    {result.score} out of {result.maxScore} Points Awarded
                </p>
            </div>

            {/* Breakdown checklist */}
            <div className="space-y-3 text-xs">
                <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
                    <span className="font-semibold text-slate-800">Correct Answers</span>
                    <span className="font-bold text-emerald-700">
                        {result.correctAnswers} / {result.totalQuestions}
                    </span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
                    <span className="font-semibold text-slate-800">Time Expended</span>
                    <span className="text-slate-600 font-medium">
                        {formatDuration(result.timeTakenMs)}
                    </span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-lg bg-slate-50 border border-slate-100">
                    <span className="font-semibold text-slate-800">Submitted</span>
                    <span className="text-slate-600 font-medium">
                        {result.submittedAt
                            ? new Date(result.submittedAt).toLocaleString()
                            : '—'}
                    </span>
                </div>
            </div>

            <div className="pt-2">
                <Link to="/join" onClick={clearAttemptToken}>
                    <Button variant="outline" className="w-full border-slate-300 text-slate-700 text-xs">
                        Return to Portal
                    </Button>
                </Link>
            </div>
        </div>
    );
}
