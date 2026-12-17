import * as React from 'react';
import { useParams, useNavigate } from 'react-router';
import { TreeviaLogo } from '@/components/shared/TreeviaLogo';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { attemptApi } from '@/features/attempts/attempt.api';
import { assessmentApi, type AssessmentLookup } from '@/features/assessments/assessment.api';
import { Loader2, AlertCircle, ArrowRight, BookOpen, Clock, CheckCircle2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { createAttemptSchema } from '@treevia/validation';
import { CreateAttemptPayload, useCreateAttempt } from '@/features/attempts';
import { InputField } from '@/components/shared/InputField';
import { useLookupAssessmentByCode } from '@/features/assessments/queries';

export function ParticipantDetailsPage() {
    const { joinCode = '' } = useParams();
    const navigate = useNavigate();

    const {
        register,
        handleSubmit,
        formState: { errors },
        setError,
    } = useForm({ resolver: zodResolver(createAttemptSchema.omit({ assessmentId: true })) });

    // const [error, setError] = React.useState<string | null>(null);

    const createAttempt = useCreateAttempt();
    const submitting = createAttempt.isPending;
    const { data: assessment, isLoading: loading } = useLookupAssessmentByCode(joinCode);

    const onSubmit = (data: Omit<CreateAttemptPayload, "assessmentId">) => {
        // if (!assessment || !data.studentName.trim() || !data.studentEmail.trim()) return;


        createAttempt.mutate(
            { ...data, assessmentId: assessment?.id as string },
            {
                onSuccess: (attempt) => {
                    navigate(`/join/${joinCode}/instructions`, {
                        state: { attemptId: attempt.id },
                    });
                },
                onError: (err) => {
                    const message = err.message || 'Failed to start assessment. Please try again.';
                    setError('root', { message });
                },
            },
        );
    };


    if (loading) {
        return (
            <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center px-4">
                <div className="flex justify-center mb-8">
                    <TreeviaLogo size="lg" />
                </div>
                <Loader2 className="w-8 h-8 animate-spin text-emerald-600" />
            </div>
        );
    }
    

    if (errors.root || !assessment) {
        return (
            <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center px-4">
                <div className="w-full max-w-md space-y-6">
                    <div className="flex justify-center mb-4">
                        <TreeviaLogo size="lg" />
                    </div>
                    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center space-y-4">
                        <div className="mx-auto w-12 h-12 rounded-2xl bg-red-100/70 flex items-center justify-center">
                            <AlertCircle className="w-6 h-6 text-red-600" />
                        </div>
                        <h1 className="text-xl font-bold tracking-tight text-slate-900">
                            {errors.root ? errors.root.message : "Assessment Not Found"}
                        </h1>
                        <p className="text-sm text-slate-500">{errors.root?.message}</p>
                        <Button
                            variant="outline"
                            onClick={() => navigate('/join')}
                            className="w-full"
                        >
                            Try Another Code
                        </Button>
                    </div>
                </div>
            </div>
        );
    }

    return (
        <div className="min-h-screen bg-[#F8FAFC] flex flex-col items-center justify-center px-4">
            <div className="w-full max-w-md space-y-5">
                {/* Assessment Info Card */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5">
                    <div className="flex items-start gap-3 mb-4">
                        <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center flex-shrink-0">
                            <BookOpen className="w-5 h-5 text-emerald-700" />
                        </div>
                        <div className="min-w-0">
                            <h2 className="text-base font-bold text-slate-900 leading-tight">
                                {assessment.title}
                            </h2>
                            {assessment.description && (
                                <p className="text-xs text-slate-500 mt-0.5 truncate">
                                    {assessment.description}
                                </p>
                            )}
                        </div>
                    </div>
                    <div className="flex items-center gap-4 text-xs text-slate-500">
                        <div className="flex items-center gap-1.5">
                            <BookOpen className="w-3.5 h-3.5" />
                            <span>{assessment.questionCount} Questions</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                            <Clock className="w-3.5 h-3.5" />
                            <span>{assessment.durationMinutes} Minutes</span>
                        </div>
                    </div>
                </div>

                {/* Student Info Card */}
                <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6">
                    <h1 className="text-lg font-bold text-slate-900 mb-1">Student Information</h1>
                    <p className="text-xs text-slate-500 mb-5">
                        Please enter your details exactly as they appear on your student ID card.
                    </p>

                    <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
                        <InputField
                            type="text"
                            label="Full Name"
                            placeholder="e.g., Jane Doe"
                            disabled={submitting}
                            errors={errors.studentName}
                            {...register('studentName')}
                        />
                        <InputField
                            type="text"
                            label="Student ID"
                            placeholder="e.g., 12345678"
                            disabled={submitting}
                            errors={errors.studentId}
                            {...register('studentId')}
                        />

                        <InputField
                            type="email"
                            label="Email Address"
                            placeholder="e.g., jane@gmail.com"
                            disabled={submitting}
                            errors={errors.studentEmail}
                            {...register('studentEmail')}
                        />

                        <div className="flex items-center gap-2 text-xs text-slate-500">
                            <CheckCircle2 className="w-3.5 h-3.5 text-slate-400" />
                            <span>Used to record your final grade.</span>
                        </div>

                        {errors.root && <p className="text-sm text-red-600">{errors.root}</p>}

                        <Button
                            type="submit"
                            // disabled={submitting}
                            className="w-full h-11 bg-emerald-800 hover:bg-emerald-900 text-white font-semibold rounded-lg shadow-xs gap-2 transition-all"
                        >
                            {submitting ? (
                                <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                                <>
                                    Continue to Instructions
                                    <ArrowRight className="w-4 h-4" />
                                </>
                            )}
                        </Button>
                    </form>
                </div>

                <p className="text-center text-[11px] text-slate-400">
                    Powered by Treevia Assessment
                </p>
            </div>
        </div>
    );
}
