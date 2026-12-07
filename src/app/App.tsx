import { Suspense } from 'react';
import { QueryProvider } from './providers/QueryProvider';
import { ThemeProvider } from './providers/ThemeProvider';
import { AuthProvider } from '@/context/AuthContext';
import { ScreenLoader } from '@/components/common/ScreenLoader';
import { ToastViewport } from '@/components/common/Toast';
import { AdminRouter } from './AdminRouter';
import { router } from './routes';

export default function App() {
  return (
    <ThemeProvider>
      <QueryProvider>
        <AuthProvider>
          <Suspense fallback={<ScreenLoader visible label="Loading SniffSpace Admin" />}>
            <AdminRouter router={router} />
          </Suspense>
          <ToastViewport />
        </AuthProvider>
      </QueryProvider>
    </ThemeProvider>
  );
}
