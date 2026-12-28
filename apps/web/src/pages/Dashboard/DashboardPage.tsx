import { Link, useNavigate } from 'react-router-dom';
import {
  Users,
  ScanLine,
  Clock,
  AlertCircle,
  CheckCircle2,
  FolderKanban,
  ArrowRight,
  Plus,
  FlaskConical
} from 'lucide-react';
import { ADMISSION_SECTIONS } from '@formflow/form-schema';
import { useAppStore } from '../../store/AppStoreContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { StatCard } from '../../components/dashboard/StatCard';
import { RecentActivityCard } from '../../components/dashboard/RecentActivityCard';
import { Card } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { ConfidenceLegend } from '../../components/review/ConfidenceLegend';

export function DashboardPage() {
  const navigate = useNavigate();
  const { metrics, activity, createStudent, seedDevFixtures } = useAppStore();
  const isDevMode = import.meta.env.VITE_APP_MODE === 'development' || import.meta.env.DEV;

  const handleQuickNewStudent = async () => {
    const created = await createStudent(null);
    navigate(`/students/${created.id}`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Admission Operations Overview"
        subtitle="Digitise handwritten student admission forms and prepare verified records for EMIS."
        actions={
          <>
            {isDevMode ? (
              <Button variant="secondary" onClick={() => void seedDevFixtures()}>
                <FlaskConical className="w-4 h-4" />
                Load Dev Fixture
              </Button>
            ) : null}
            <Button variant="secondary" onClick={() => void handleQuickNewStudent()}>
              <Plus className="w-4 h-4" />
              New Student
            </Button>
            <Link
              to="/scanner"
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-forest-900 text-white hover:bg-forest-800 transition-colors"
            >
              <ScanLine className="w-4 h-4" />
              Pair Scanner
            </Link>
          </>
        }
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <StatCard
          label="Total Students"
          value={metrics.totalStudents}
          icon={<Users className="w-4 h-4" />}
          helper="Active student records"
        />
        <StatCard
          label="Total Scanned Records"
          value={metrics.totalScannedRecords}
          icon={<ScanLine className="w-4 h-4" />}
          helper="Records with captured pages"
        />
        <StatCard
          label="Pending OCR"
          value={metrics.pendingOcr}
          icon={<Clock className="w-4 h-4" />}
          helper="Queued for handwriting OCR"
        />
        <StatCard
          label="Awaiting Review"
          value={metrics.awaitingReview}
          icon={<AlertCircle className="w-4 h-4" />}
          helper="Requires staff verification"
        />
        <StatCard
          label="Completed Records"
          value={metrics.completedRecords}
          icon={<CheckCircle2 className="w-4 h-4" />}
          helper="Verified and applied"
        />
        <StatCard
          label="Total Batches"
          value={metrics.totalBatches}
          icon={<FolderKanban className="w-4 h-4" />}
          helper="Organised intake groups"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <RecentActivityCard events={activity} />

          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  EMIS Section Workflow Coverage
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Five section-by-section application stages mapped to Student_Admission_Form_v5.pdf
                </p>
              </div>
              <ConfidenceLegend />
            </div>
            <div className="divide-y divide-slate-100">
              {ADMISSION_SECTIONS.map((section) => (
                <div key={section.id} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      {section.order}. {section.title}
                    </p>
                    <p className="text-xs text-slate-500">{section.description}</p>
                  </div>
                  <Badge tone="forest">Schema Ready</Badge>
                </div>
              ))}
            </div>
          </Card>
        </div>

        <Card className="p-5 flex flex-col justify-between">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">Workspace Quick Links</h2>
            <p className="text-xs text-slate-500 mt-1">
              Navigate directly to core administrative modules.
            </p>
            <div className="mt-4 space-y-2">
              <Link
                to="/students"
                className="flex items-center justify-between p-3 rounded-lg border border-slate-200 hover:border-forest-700 hover:bg-forest-50/50 transition-colors text-sm font-medium text-slate-800"
              >
                <span>Browse Student Records</span>
                <ArrowRight className="w-4 h-4 text-forest-800" />
              </Link>
              <Link
                to="/batches"
                className="flex items-center justify-between p-3 rounded-lg border border-slate-200 hover:border-forest-700 hover:bg-forest-50/50 transition-colors text-sm font-medium text-slate-800"
              >
                <span>Manage Intake Batches</span>
                <ArrowRight className="w-4 h-4 text-forest-800" />
              </Link>
              <Link
                to="/settings"
                className="flex items-center justify-between p-3 rounded-lg border border-slate-200 hover:border-forest-700 hover:bg-forest-50/50 transition-colors text-sm font-medium text-slate-800"
              >
                <span>Configure OCR & AI Adapters</span>
                <ArrowRight className="w-4 h-4 text-forest-800" />
              </Link>
            </div>
          </div>
          <div className="mt-6 pt-4 border-t border-slate-100 text-xs text-slate-500">
            Safety rule: FormFlow never submits EMIS forms automatically. Staff verify and submit manually.
          </div>
        </Card>
      </div>
    </div>
  );
}
