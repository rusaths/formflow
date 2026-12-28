import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppStoreProvider } from './store/AppStoreContext';
import { AppShell } from './components/layout/AppShell';
import { MobileShell } from './components/layout/MobileShell';
import { DashboardPage } from './pages/Dashboard/DashboardPage';
import { StudentsPage } from './pages/Students/StudentsPage';
import { StudentDetailPage } from './pages/Students/StudentDetailPage';
import { BatchesPage } from './pages/Batches/BatchesPage';
import { ScannerPage } from './pages/Scanner/ScannerPage';
import { SettingsPage } from './pages/Settings/SettingsPage';
import { MobileScannerPage } from './pages/MobileScanner/MobileScannerPage';

export function App() {
  return (
    <AppStoreProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/students" element={<StudentsPage />} />
            <Route path="/students/:id" element={<StudentDetailPage />} />
            <Route path="/review/:id" element={<StudentDetailPage />} />
            <Route path="/batches" element={<BatchesPage />} />
            <Route path="/scanner" element={<ScannerPage />} />
            <Route path="/settings" element={<SettingsPage />} />
          </Route>
          <Route path="/mobile" element={<MobileShell />}>
            <Route index element={<MobileScannerPage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AppStoreProvider>
  );
}

export default App;
