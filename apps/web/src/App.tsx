import { ErrorBoundary } from './components/shared/ErrorBoundary';
import { QueryProvider } from './app/providers';
import { AuthProvider } from './app/providers/AuthProvider';
import { BrowserRouter } from 'react-router';
import { ThemeProvider } from 'next-themes';
import { routes } from './app/router/routes';

export default function App() {
    return (
        <ErrorBoundary>
            <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
                <QueryProvider>
                    <BrowserRouter>
                        <AuthProvider>
                            {routes}
                        </AuthProvider>
                    </BrowserRouter>
                </QueryProvider>
            </ThemeProvider>
        </ErrorBoundary>
    );
}
