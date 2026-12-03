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
import { HomePage } from './pages/Home';
import { StructurePage } from './pages/Structure';
import { PersonPage } from './pages/Person';
import { IntakePage } from './pages/Intake';
import { OnboardingPage, OnboardingPlanPage } from './pages/Onboarding';
import { CourseDetailPage, CoursesPage } from './pages/Courses';
import { DuplicatesPage } from './pages/Duplicates';
import { ImportPage } from './pages/Import';
import { LoginPage } from './pages/Login';
import { AccountPage, InvitePage } from './pages/Account';
import { WebinarDetailPage, WebinarsPage } from './pages/Webinars';
import { MetricRecordsPage } from './pages/MetricRecords';
import { PipelinePage } from './pages/Pipeline';
import { ReportsPage } from './pages/Reports';
import { TasksPage } from './pages/Tasks';
import { MetaProvider, useMetaCtx } from './state';

function App() {
  const { status, meta } = useMetaCtx();
  const invite = window.location.pathname.match(/^\/einladung\/([\w-]+)$/);
  if (invite) return <InvitePage token={invite[1]} />;
  if (status === 'loading') return <Spinner />;
  if (status === 'anon') return <LoginPage />;
  return (
    <Layout>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/eingang" element={<IntakePage />} />
        <Route path="/webinare" element={<WebinarsPage />} />
        <Route path="/webinare/:id" element={<WebinarDetailPage />} />
        <Route path="/struktur" element={<StructurePage />} />
        <Route path="/struktur/:id" element={<PersonPage />} />
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route path="/onboarding/:userId" element={<OnboardingPlanPage />} />
        <Route path="/kurse" element={<CoursesPage />} />
        <Route path="/kurse/:id" element={<CourseDetailPage />} />
        <Route path="/konto" element={<AccountPage />} />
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
