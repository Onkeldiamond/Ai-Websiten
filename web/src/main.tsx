import '@fontsource-variable/inter';
import './theme.css';
import './styles.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Layout } from './components/Layout';
import { Spinner, ToastProvider } from './components/ui';
import { AdminPage } from './pages/Admin';
import { AppointmentsPage } from './pages/Appointments';
import { ContactDetailPage } from './pages/ContactDetail';
import { ContactsPage } from './pages/Contacts';
import { DashboardPage } from './pages/Dashboard';
import { DuplicatesPage } from './pages/Duplicates';
import { ImportPage } from './pages/Import';
import { LoginPage } from './pages/Login';
import { MetricRecordsPage } from './pages/MetricRecords';
import { PipelinePage } from './pages/Pipeline';
import { ReportsPage } from './pages/Reports';
import { TasksPage } from './pages/Tasks';
import { MetaProvider, useMetaCtx } from './state';

function App() {
  const { status, meta } = useMetaCtx();
  if (status === 'loading') return <Spinner />;
  if (status === 'anon') return <LoginPage />;
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/kontakte" element={<ContactsPage />} />
        <Route path="/kontakte/:id" element={<ContactDetailPage />} />
        <Route path="/pipeline" element={<PipelinePage />} />
        <Route path="/termine" element={<AppointmentsPage />} />
        <Route path="/aufgaben" element={<TasksPage />} />
        <Route path="/auswertung" element={<ReportsPage />} />
        <Route path="/kennzahl/:key" element={<MetricRecordsPage />} />
        <Route path="/dubletten" element={<DuplicatesPage />} />
        <Route path="/import" element={<ImportPage />} />
        {meta?.user.role === 'admin' && <Route path="/verwaltung" element={<AdminPage />} />}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <MetaProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </MetaProvider>
    </BrowserRouter>
  </StrictMode>,
);
