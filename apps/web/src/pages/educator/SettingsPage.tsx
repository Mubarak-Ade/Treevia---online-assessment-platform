import { PageHeader } from '@/components/shared/PageHeader';
import { Card, CardContent } from '@/components/ui/card';
import { useAuth } from '@/features/auth/auth.hook';
import { User, Shield } from 'lucide-react';

export function SettingsPage() {
    const { user } = useAuth();

    return (
        <div className="max-w-4xl space-y-6">
            <PageHeader
                title="Account Settings"
                description="Your Treevia account details."
            />

            <Card className="bg-white border-slate-200/80 shadow-2xs">
                <CardContent className="p-6 space-y-4">
                    <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                        <User className="w-4 h-4 text-emerald-700" />
                        <h3 className="text-sm font-bold text-slate-900">
                            Personal Information
                        </h3>
                    </div>

                    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                        <div className="space-y-1">
                            <dt className="text-slate-500 font-medium">Full Name</dt>
                            <dd className="font-semibold text-slate-900">
                                {user?.name || '—'}
                            </dd>
                        </div>
                        <div className="space-y-1">
                            <dt className="text-slate-500 font-medium">Account Email</dt>
                            <dd className="font-semibold text-slate-900 break-all">
                                {user?.email || '—'}
                            </dd>
                        </div>
                        <div className="space-y-1">
                            <dt className="text-slate-500 font-medium">Role</dt>
                            <dd className="font-semibold text-slate-900 capitalize">
                                {user?.role || '—'}
                            </dd>
                        </div>
                    </dl>
                </CardContent>
            </Card>

            <Card className="bg-white border-slate-200/80 shadow-2xs">
                <CardContent className="p-6 space-y-3">
                    <div className="flex items-center gap-2 pb-3 border-b border-slate-100">
                        <Shield className="w-4 h-4 text-emerald-700" />
                        <h3 className="text-sm font-bold text-slate-900">
                            Account & Security
                        </h3>
                    </div>
                    <p className="text-xs text-slate-600 leading-relaxed">
                        Your session is protected by a short-lived access token and a secure
                        refresh cookie. Profile editing and password recovery are not yet available
                        in this version of Treevia; contact your administrator if you need to
                        update your account details.
                    </p>
                </CardContent>
            </Card>
        </div>
    );
}
