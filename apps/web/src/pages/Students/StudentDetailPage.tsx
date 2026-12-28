import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns2,
  Eye,
  Filter,
  Plus,
  Save,
  ScanText,
  Trash2,
  Upload
} from 'lucide-react';
import type { ProcessingStatus, SectionId, SectionStatus } from '@formflow/shared-types';
import {
  ADDRESS_TYPE_OPTIONS,
  ADMISSION_SECTIONS,
  createEmptySibling,
  ETHNICITY_OPTIONS,
  GENDER_OPTIONS,
  getFieldValue,
  GUARDIAN_RELATIONSHIP_OPTIONS,
  GUARDIAN_TITLE_OPTIONS,
  HOUSEHOLD_INCOME_OPTIONS,
  RELIGION_OPTIONS,
  TRAVEL_MODE_OPTIONS,
  WELFARE_PROGRAMMES,
  type GuardianRecord,
  type StudentRecord
} from '@formflow/form-schema';
import { validateStudentSection } from '@formflow/validation';
import { useAppStore } from '../../store/AppStoreContext';
import { PageHeader } from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { DocumentPreviewModal } from '../../components/records/DocumentPreviewModal';
import { OcrDiagnosticsPanel } from '../../components/review/OcrDiagnosticsPanel';
import { ConfidenceLegend } from '../../components/review/ConfidenceLegend';
import { SectionStatusBar } from '../../components/review/SectionStatusBar';
import { SplitDocumentViewer } from '../../components/review/SplitDocumentViewer';
import {
  applyUserCorrection,
  ReviewBooleanRadio,
  ReviewRadioGroup,
  ReviewSelectField,
  ReviewTextField
} from '../../components/review/ReviewFieldControls';
import {
  fetchStudentOcrRunApi,
  runStudentOcrApi,
  type OcrRunSummary
} from '../../services/ocr';

export function StudentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const {
    studentRecords,
    batches,
    settings,
    updateStudent,
    deleteStudent,
    attachDocumentToStudent,
    refreshFromApi
  } = useAppStore();

  const currentIdx = studentRecords.findIndex((s) => s.id === id);
  const existing = currentIdx >= 0 ? studentRecords[currentIdx] : undefined;

  const [draft, setDraft] = useState<StudentRecord | null>(existing ?? null);
  const [isDirty, setIsDirty] = useState(false);
  const [activeSection, setActiveSection] = useState<SectionId>('identity');
  const [needsReviewOnly, setNeedsReviewOnly] = useState(false);
  const [showSplitViewer, setShowSplitViewer] = useState(true);
  const [saveBanner, setSaveBanner] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [showDocsModal, setShowDocsModal] = useState(false);
  const [ocrRun, setOcrRun] = useState<OcrRunSummary | null>(null);
  const [runningOcr, setRunningOcr] = useState(false);
  const [showOcrPanel, setShowOcrPanel] = useState(false);

  useEffect(() => {
    if (existing) {
      setDraft(existing);
      setIsDirty(false);
    }
  }, [existing?.id]);

  useEffect(() => {
    if (!id) return;
    setOcrRun(null);
    fetchStudentOcrRunApi(id).then((run) => {
      if (run) setOcrRun(run);
    });
  }, [id]);

  const mutateDraft = (updater: (prev: StudentRecord) => StudentRecord) => {
    setDraft((prev) => (prev ? updater(prev) : prev));
    setIsDirty(true);
  };

  const issueCounts = useMemo<Record<SectionId, number>>(() => {
    if (!draft) {
      return {
        identity: 0,
        contacts: 0,
        guardians_siblings: 0,
        special_needs: 0,
        socioeconomic: 0
      };
    }
    return {
      identity: validateStudentSection(draft.form, 'identity').length,
      contacts: validateStudentSection(draft.form, 'contacts').length,
      guardians_siblings: validateStudentSection(draft.form, 'guardians_siblings').length,
      special_needs: validateStudentSection(draft.form, 'special_needs').length,
      socioeconomic: validateStudentSection(draft.form, 'socioeconomic').length
    };
  }, [draft]);

  const sectionIssues = useMemo(() => {
    if (!draft) return [];
    return validateStudentSection(draft.form, activeSection);
  }, [draft, activeSection]);

  if (!draft) {
    return (
      <Card className="p-8 text-center space-y-3">
        <p className="text-sm font-medium text-slate-800">Student record not found.</p>
        <Link to="/students" className="text-sm text-forest-900 underline">
          Return to Student Records
        </Link>
      </Card>
    );
  }

  const displayName =
    getFieldValue(draft.form.identity.fullName) ||
    getFieldValue(draft.form.identity.nameWithInitials) ||
    `Student ${draft.id.slice(-6)}`;

  const handleSave = async (overrideRecord?: StudentRecord) => {
    const target = overrideRecord ?? draft;
    const saved = await updateStudent(target);
    setDraft(saved);
    setIsDirty(false);
    setSaveBanner('Corrections saved to persistent storage.');
    setTimeout(() => setSaveBanner(null), 3000);
    return saved;
  };

  const handleNavigateStudent = async (targetId: string) => {
    if (isDirty) {
      await updateStudent(draft);
      setIsDirty(false);
    }
    navigate(`/students/${targetId}`);
  };

  const handleConfirmSection = async (nextStatus: SectionStatus) => {
    const blockingErrors = sectionIssues.filter((i) => i.severity === 'error');
    if (nextStatus === 'ready_to_apply' && blockingErrors.length > 0) {
      setErrorBanner(
        `Resolve ${blockingErrors.length} required error(s) before marking this section Ready to Apply.`
      );
      const needsAttentionRecord: StudentRecord = {
        ...draft,
        sectionStatuses: { ...draft.sectionStatuses, [activeSection]: 'needs_attention' }
      };
      await handleSave(needsAttentionRecord);
      return;
    }

    setErrorBanner(null);
    const updatedStatuses = { ...draft.sectionStatuses, [activeSection]: nextStatus };
    const allReady = Object.values(updatedStatuses).every(
      (s) => s === 'ready_to_apply' || s === 'applied'
    );
    const nextRecord: StudentRecord = {
      ...draft,
      sectionStatuses: updatedStatuses,
      processingStatus: allReady ? 'verified' : draft.processingStatus
    };
    await handleSave(nextRecord);
    setSaveBanner(
      nextStatus === 'ready_to_apply'
        ? 'Section confirmed Ready to Apply to EMIS.'
        : 'Section status updated.'
    );
  };

  const handleRunOcr = async () => {
    setErrorBanner(null);
    setRunningOcr(true);
    try {
      const result = await runStudentOcrApi(draft.id, {
        ocrProvider: settings.ocrProvider,
        aiProvider: settings.aiProvider,
        institutionalConsentGranted: settings.institutionalConsent
      });
      setDraft(result.student);
      setIsDirty(false);
      setOcrRun(result.ocrRun);
      setShowOcrPanel(true);
      await refreshFromApi();
      setSaveBanner(
        `OCR & extraction completed (${result.ocrRun.ocrProviderId} / ${result.ocrRun.aiProviderId}). User corrections were preserved.`
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'OCR processing failed.');
    } finally {
      setRunningOcr(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Delete student record "${displayName}"? This cannot be undone.`)) {
      return;
    }
    await deleteStudent(draft.id);
    navigate('/students');
  };

  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      const mimeType =
        file.type === 'application/pdf'
          ? 'application/pdf'
          : file.type === 'image/png'
            ? 'image/png'
            : 'image/jpeg';
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result ?? ''));
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      await attachDocumentToStudent(draft.id, mimeType, dataUrl);
    }
    setSaveBanner(`Uploaded ${files.length} document page(s).`);
  };

  const updateGuardian = (
    key: 'guardian1' | 'guardian2',
    updater: (g: GuardianRecord) => GuardianRecord
  ) => {
    mutateDraft((prev) => ({
      ...prev,
      form: {
        ...prev.form,
        guardiansAndSiblings: {
          ...prev.form.guardiansAndSiblings,
          [key]: updater(prev.form.guardiansAndSiblings[key])
        }
      }
    }));
  };

  const setPrimaryGuardianExclusive = (which: 'guardian1' | 'guardian2') => {
    mutateDraft((prev) => ({
      ...prev,
      form: {
        ...prev.form,
        guardiansAndSiblings: {
          ...prev.form.guardiansAndSiblings,
          guardian1: {
            ...prev.form.guardiansAndSiblings.guardian1,
            isPrimaryGuardian: applyUserCorrection(
              prev.form.guardiansAndSiblings.guardian1.isPrimaryGuardian,
              which === 'guardian1'
            )
          },
          guardian2: {
            ...prev.form.guardiansAndSiblings.guardian2,
            isPrimaryGuardian: applyUserCorrection(
              prev.form.guardiansAndSiblings.guardian2.isPrimaryGuardian,
              which === 'guardian2'
            )
          }
        }
      }
    }));
  };

  const prevStudent = currentIdx > 0 ? studentRecords[currentIdx - 1] : undefined;
  const nextStudent =
    currentIdx >= 0 && currentIdx < studentRecords.length - 1
      ? studentRecords[currentIdx + 1]
      : undefined;

  const activeSectionIdx = ADMISSION_SECTIONS.findIndex((s) => s.id === activeSection);
  const activeSectionDef = ADMISSION_SECTIONS[activeSectionIdx] ?? ADMISSION_SECTIONS[0]!;

  return (
    <div className="space-y-5">
      {/* Top Toolbar: Record Navigation & Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            to="/students"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-forest-900 hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            All Records
          </Link>
          {studentRecords.length > 1 ? (
            <div className="flex items-center gap-1 border-l border-slate-200 pl-3">
              <Button
                variant="secondary"
                size="sm"
                disabled={!prevStudent}
                onClick={() => prevStudent && void handleNavigateStudent(prevStudent.id)}
                title="Save & open previous student"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Prev
              </Button>
              <span className="text-[11px] text-slate-500 px-1.5">
                {currentIdx + 1} / {studentRecords.length}
              </span>
              <Button
                variant="secondary"
                size="sm"
                disabled={!nextStudent}
                onClick={() => nextStudent && void handleNavigateStudent(nextStudent.id)}
                title="Save & open next student"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </Button>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setNeedsReviewOnly((v) => !v)}
          >
            <Filter className="w-3.5 h-3.5" />
            {needsReviewOnly ? 'Showing Review Only' : 'Needs Review Only'}
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setShowSplitViewer((v) => !v)}
          >
            <Columns2 className="w-3.5 h-3.5" />
            {showSplitViewer ? 'Hide Scan Panel' : 'Side-by-Side Scan'}
          </Button>
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            Attach Page
            <input
              type="file"
              accept="image/jpeg,image/png,application/pdf"
              multiple
              className="hidden"
              onChange={(e) => void handleFileUpload(e.target.files)}
            />
          </label>
          <Button
            variant="secondary"
            size="sm"
            disabled={draft.pages.length === 0 || runningOcr}
            onClick={() => void handleRunOcr()}
          >
            <ScanText className="w-3.5 h-3.5" />
            {runningOcr ? 'Running OCR...' : 'Run OCR'}
          </Button>
          {ocrRun ? (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setShowOcrPanel((prev) => !prev)}
            >
              {showOcrPanel ? 'Hide OCR Log' : 'OCR Log'}
            </Button>
          ) : null}
          <Button variant="secondary" size="sm" onClick={() => setShowDocsModal(true)}>
            <Eye className="w-3.5 h-3.5" />
            Modal ({draft.pages.length})
          </Button>
          <Button variant="danger" size="sm" onClick={() => void handleDelete()}>
            <Trash2 className="w-3.5 h-3.5" />
          </Button>
          <Button size="sm" onClick={() => void handleSave()}>
            <Save className="w-3.5 h-3.5" />
            {isDirty ? 'Save Corrections *' : 'Saved'}
          </Button>
        </div>
      </div>

      <PageHeader
        title={displayName}
        subtitle={`Record ID: ${draft.id} · ${draft.pages.length} page(s) attached`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ConfidenceLegend />
            <select
              aria-label="Assigned Batch"
              value={draft.batchId ?? ''}
              onChange={(e) => mutateDraft((prev) => ({ ...prev, batchId: e.target.value || null }))}
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="">No Batch</option>
              {batches.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Processing Status"
              value={draft.processingStatus}
              onChange={(e) =>
                mutateDraft((prev) => ({
                  ...prev,
                  processingStatus: e.target.value as ProcessingStatus
                }))
              }
              className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
            >
              <option value="captured">Captured</option>
              <option value="pending_ocr">Pending OCR</option>
              <option value="awaiting_review">Awaiting Review</option>
              <option value="verified">Verified</option>
              <option value="completed">Completed</option>
            </select>
          </div>
        }
      />

      {saveBanner ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" />
          {saveBanner}
        </div>
      ) : null}

      {errorBanner ? (
        <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4" />
          {errorBanner}
        </div>
      ) : null}

      {showOcrPanel && ocrRun ? <OcrDiagnosticsPanel ocrRun={ocrRun} /> : null}

      <SectionStatusBar
        activeSection={activeSection}
        sectionStatuses={draft.sectionStatuses}
        issueCounts={issueCounts}
        onSelectSection={setActiveSection}
      />

      <div className={showSplitViewer ? 'grid grid-cols-1 xl:grid-cols-12 gap-6' : ''}>
        <div className={showSplitViewer ? 'xl:col-span-7 space-y-5' : 'space-y-5'}>
          {sectionIssues.length > 0 ? (
            <Card className="p-4 border-amber-200 bg-amber-50/60">
              <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 mb-2">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                {sectionIssues.length} validation item(s) in {activeSectionDef.shortTitle}
              </div>
              <ul className="list-disc pl-5 text-xs text-amber-800 space-y-0.5">
                {sectionIssues.map((issue) => (
                  <li key={issue.fieldPath}>{issue.message}</li>
                ))}
              </ul>
            </Card>
          ) : (
            <div className="flex items-center gap-2 text-xs text-emerald-700">
              <Badge tone="success">All required fields in {activeSectionDef.shortTitle} validated</Badge>
            </div>
          )}

          {/* SECTION 1: STUDENT IDENTITY */}
          {activeSection === 'identity' ? (
            <Card className="p-6 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <ReviewTextField
                  label="School Name"
                  field={draft.form.identity.schoolName}
                  needsReviewOnly={needsReviewOnly}
                  onChange={(v) =>
                    mutateDraft((p) => ({
                      ...p,
                      form: { ...p.form, identity: { ...p.form.identity, schoolName: v } }
                    }))
                  }
                />
                <ReviewTextField
                  label="Census / School Number"
                  field={draft.form.identity.censusSchoolNumber}
                  needsReviewOnly={needsReviewOnly}
                  onChange={(v) =>
                    mutateDraft((p) => ({
                      ...p,
                      form: { ...p.form, identity: { ...p.form.identity, censusSchoolNumber: v } }
                    }))
                  }
                />
                <ReviewTextField
                  label="Full Name"
                  required
                  field={draft.form.identity.fullName}
                  needsReviewOnly={needsReviewOnly}
                  onChange={(v) =>
                    mutateDraft((p) => ({
                      ...p,
                      form: { ...p.form, identity: { ...p.form.identity, fullName: v } }
                    }))
                  }
                />
                <ReviewTextField
                  label="First Name"
                  required
                  field={draft.form.identity.firstName}
                  needsReviewOnly={needsReviewOnly}
                  onChange={(v) =>
                    mutateDraft((p) => ({
                      ...p,
                      form: { ...p.form, identity: { ...p.form.identity, firstName: v } }
                    }))
                  }
                />
                <ReviewTextField
                  label="Middle Name"
                  field={draft.form.identity.middleName}
                  needsReviewOnly={needsReviewOnly}
                  onChange={(v) =>
                    mutateDraft((p) => ({
                      ...p,
                      form: { ...p.form, identity: { ...p.form.identity, middleName: v } }
                    }))
                  }
                />
                <ReviewTextField
                  label="Last Name / Surname"
                  field={draft.form.identity.lastName}
                  needsReviewOnly={needsReviewOnly}
                  onChange={(v) =>
                    mutateDraft((p) => ({
                      ...p,
                      form: { ...p.form, identity: { ...p.form.identity, lastName: v } }
                    }))
                  }
                />
                <ReviewTextField
                  label="Name with Initials"
                  required
                  field={draft.form.identity.nameWithInitials}
                  needsReviewOnly={needsReviewOnly}
                  onChange={(v) =>
                    mutateDraft((p) => ({
                      ...p,
                      form: { ...p.form, identity: { ...p.form.identity, nameWithInitials: v } }
                    }))
                  }
                />
                <ReviewTextField
                  label="Previous Full Name"
                  field={draft.form.identity.previousFullName}
                  needsReviewOnly={needsReviewOnly}
                  onChange={(v) =>
                    mutateDraft((p) => ({
                      ...p,
                      form: { ...p.form, identity: { ...p.form.identity, previousFullName: v } }
                    }))
                  }
                />
                <ReviewTextField
                  label="Date of Birth"
                  type="date"
                  required
                  field={draft.form.identity.dateOfBirth}
                  needsReviewOnly={needsReviewOnly}
                  onChange={(v) =>
                    mutateDraft((p) => ({
                      ...p,
                      form: { ...p.form, identity: { ...p.form.identity, dateOfBirth: v } }
                    }))
                  }
                />
                <ReviewRadioGroup
                  label="Gender"
                  name="student-gender"
                  required
                  field={draft.form.identity.gender}
                  options={GENDER_OPTIONS}
                  needsReviewOnly={needsReviewOnly}
                  onChange={(v) =>
                    mutateDraft((p) => ({
                      ...p,
                      form: { ...p.form, identity: { ...p.form.identity, gender: v } }
                    }))
                  }
                />
                <ReviewSelectField
                  label="Ethnicity"
                  field={draft.form.identity.ethnicity}
                  options={ETHNICITY_OPTIONS}
                  needsReviewOnly={needsReviewOnly}
                  onChange={(v) =>
                    mutateDraft((p) => ({
                      ...p,
                      form: { ...p.form, identity: { ...p.form.identity, ethnicity: v } }
                    }))
                  }
                />
                {getFieldValue(draft.form.identity.ethnicity) === 'Other' ? (
                  <ReviewTextField
                    label="Ethnicity (Other)"
                    field={draft.form.identity.ethnicityOther}
                    needsReviewOnly={needsReviewOnly}
                    onChange={(v) =>
                      mutateDraft((p) => ({
                        ...p,
                        form: { ...p.form, identity: { ...p.form.identity, ethnicityOther: v } }
                      }))
                    }
                  />
                ) : null}
                <ReviewSelectField
                  label="Religion"
                  required
                  field={draft.form.identity.religion}
                  options={RELIGION_OPTIONS}
                  needsReviewOnly={needsReviewOnly}
                  onChange={(v) =>
                    mutateDraft((p) => ({
                      ...p,
                      form: { ...p.form, identity: { ...p.form.identity, religion: v } }
                    }))
                  }
                />
                {getFieldValue(draft.form.identity.religion) === 'Other' ? (
                  <ReviewTextField
                    label="Religion (Other)"
                    field={draft.form.identity.religionOther}
                    needsReviewOnly={needsReviewOnly}
                    onChange={(v) =>
                      mutateDraft((p) => ({
                        ...p,
                        form: { ...p.form, identity: { ...p.form.identity, religionOther: v } }
                      }))
                    }
                  />
                ) : null}
                <ReviewTextField
                  label="NIC Number"
                  field={draft.form.identity.nicNumber}
                  needsReviewOnly={needsReviewOnly}
                  onChange={(v) =>
                    mutateDraft((p) => ({
                      ...p,
                      form: { ...p.form, identity: { ...p.form.identity, nicNumber: v } }
                    }))
                  }
                />
                <ReviewTextField
                  label="Admission No."
                  required
                  field={draft.form.identity.admissionNumber}
                  needsReviewOnly={needsReviewOnly}
                  onChange={(v) =>
                    mutateDraft((p) => ({
                      ...p,
                      form: { ...p.form, identity: { ...p.form.identity, admissionNumber: v } }
                    }))
                  }
                />
                <ReviewTextField
                  label="Date of Admission to School"
                  type="date"
                  required
                  field={draft.form.identity.dateOfAdmission}
                  needsReviewOnly={needsReviewOnly}
                  onChange={(v) =>
                    mutateDraft((p) => ({
                      ...p,
                      form: { ...p.form, identity: { ...p.form.identity, dateOfAdmission: v } }
                    }))
                  }
                />
                <ReviewTextField
                  label="Grade"
                  required
                  field={draft.form.identity.grade}
                  needsReviewOnly={needsReviewOnly}
                  onChange={(v) =>
                    mutateDraft((p) => ({
                      ...p,
                      form: { ...p.form, identity: { ...p.form.identity, grade: v } }
                    }))
                  }
                />
                <ReviewTextField
                  label="Academic Year"
                  required
                  field={draft.form.identity.academicYear}
                  needsReviewOnly={needsReviewOnly}
                  onChange={(v) =>
                    mutateDraft((p) => ({
                      ...p,
                      form: { ...p.form, identity: { ...p.form.identity, academicYear: v } }
                    }))
                  }
                />
              </div>

              <div className="pt-4 border-t border-slate-200 space-y-4">
                <h3 className="text-sm font-semibold text-slate-900">Birth Details</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <ReviewBooleanRadio
                    label="Birth Certificate Available?"
                    name="bc-available"
                    required
                    field={draft.form.identity.birthCertificateAvailable}
                    needsReviewOnly={needsReviewOnly}
                    onChange={(v) =>
                      mutateDraft((p) => ({
                        ...p,
                        form: {
                          ...p.form,
                          identity: { ...p.form.identity, birthCertificateAvailable: v }
                        }
                      }))
                    }
                  />
                  <ReviewTextField
                    label="Birth Certificate Number"
                    required={getFieldValue(draft.form.identity.birthCertificateAvailable) === true}
                    field={draft.form.identity.birthCertificateNumber}
                    needsReviewOnly={needsReviewOnly}
                    onChange={(v) =>
                      mutateDraft((p) => ({
                        ...p,
                        form: {
                          ...p.form,
                          identity: { ...p.form.identity, birthCertificateNumber: v }
                        }
                      }))
                    }
                  />
                  <ReviewTextField
                    label="Age Estimation Certificate No."
                    field={draft.form.identity.ageEstimationCertificateNumber}
                    needsReviewOnly={needsReviewOnly}
                    onChange={(v) =>
                      mutateDraft((p) => ({
                        ...p,
                        form: {
                          ...p.form,
                          identity: { ...p.form.identity, ageEstimationCertificateNumber: v }
                        }
                      }))
                    }
                  />
                  <ReviewTextField
                    label="Birth Province"
                    required
                    field={draft.form.identity.birthProvince}
                    needsReviewOnly={needsReviewOnly}
                    onChange={(v) =>
                      mutateDraft((p) => ({
                        ...p,
                        form: { ...p.form, identity: { ...p.form.identity, birthProvince: v } }
                      }))
                    }
                  />
                  <ReviewTextField
                    label="Birth District"
                    required
                    field={draft.form.identity.birthDistrict}
                    needsReviewOnly={needsReviewOnly}
                    onChange={(v) =>
                      mutateDraft((p) => ({
                        ...p,
                        form: { ...p.form, identity: { ...p.form.identity, birthDistrict: v } }
                      }))
                    }
                  />
                  <ReviewTextField
                    label="Birth Divisional Secretariat"
                    required
                    field={draft.form.identity.birthDivisionalSecretariat}
                    needsReviewOnly={needsReviewOnly}
                    onChange={(v) =>
                      mutateDraft((p) => ({
                        ...p,
                        form: {
                          ...p.form,
                          identity: { ...p.form.identity, birthDivisionalSecretariat: v }
                        }
                      }))
                    }
                  />
                </div>
              </div>
            </Card>
          ) : null}

          {/* SECTION 2: CONTACTS & ADDRESS */}
          {activeSection === 'contacts' ? (
            <Card className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4">
              <ReviewRadioGroup
                label="Address Type"
                name="address-type"
                required
                field={draft.form.contacts.addressType}
                options={ADDRESS_TYPE_OPTIONS}
                needsReviewOnly={needsReviewOnly}
                onChange={(v) =>
                  mutateDraft((p) => ({
                    ...p,
                    form: { ...p.form, contacts: { ...p.form.contacts, addressType: v } }
                  }))
                }
              />
              {getFieldValue(draft.form.contacts.addressType) === 'Other' ? (
                <ReviewTextField
                  label="Address Type (Other)"
                  field={draft.form.contacts.addressTypeOther}
                  needsReviewOnly={needsReviewOnly}
                  onChange={(v) =>
                    mutateDraft((p) => ({
                      ...p,
                      form: { ...p.form, contacts: { ...p.form.contacts, addressTypeOther: v } }
                    }))
                  }
                />
              ) : null}
              <ReviewTextField
                label="Address Line 1"
                required
                field={draft.form.contacts.addressLine1}
                needsReviewOnly={needsReviewOnly}
                onChange={(v) =>
                  mutateDraft((p) => ({
                    ...p,
                    form: { ...p.form, contacts: { ...p.form.contacts, addressLine1: v } }
                  }))
                }
              />
              <ReviewTextField
                label="Address Line 2"
                field={draft.form.contacts.addressLine2}
                needsReviewOnly={needsReviewOnly}
                onChange={(v) =>
                  mutateDraft((p) => ({
                    ...p,
                    form: { ...p.form, contacts: { ...p.form.contacts, addressLine2: v } }
                  }))
                }
              />
              <ReviewTextField
                label="Residence Since"
                type="date"
                required
                field={draft.form.contacts.residenceSince}
                needsReviewOnly={needsReviewOnly}
                onChange={(v) =>
                  mutateDraft((p) => ({
                    ...p,
                    form: { ...p.form, contacts: { ...p.form.contacts, residenceSince: v } }
                  }))
                }
              />
              <ReviewTextField
                label="Postal Code"
                required
                field={draft.form.contacts.postalCode}
                needsReviewOnly={needsReviewOnly}
                onChange={(v) =>
                  mutateDraft((p) => ({
                    ...p,
                    form: { ...p.form, contacts: { ...p.form.contacts, postalCode: v } }
                  }))
                }
              />
              <ReviewTextField
                label="Province"
                required
                field={draft.form.contacts.province}
                needsReviewOnly={needsReviewOnly}
                onChange={(v) =>
                  mutateDraft((p) => ({
                    ...p,
                    form: { ...p.form, contacts: { ...p.form.contacts, province: v } }
                  }))
                }
              />
              <ReviewTextField
                label="District"
                required
                field={draft.form.contacts.district}
                needsReviewOnly={needsReviewOnly}
                onChange={(v) =>
                  mutateDraft((p) => ({
                    ...p,
                    form: { ...p.form, contacts: { ...p.form.contacts, district: v } }
                  }))
                }
              />
              <ReviewTextField
                label="City / Town"
                required
                field={draft.form.contacts.cityOrTown}
                needsReviewOnly={needsReviewOnly}
                onChange={(v) =>
                  mutateDraft((p) => ({
                    ...p,
                    form: { ...p.form, contacts: { ...p.form.contacts, cityOrTown: v } }
                  }))
                }
              />
              <ReviewTextField
                label="DS Division"
                required
                field={draft.form.contacts.divisionalSecretariat}
                needsReviewOnly={needsReviewOnly}
                onChange={(v) =>
                  mutateDraft((p) => ({
                    ...p,
                    form: {
                      ...p.form,
                      contacts: { ...p.form.contacts, divisionalSecretariat: v }
                    }
                  }))
                }
              />
              <ReviewTextField
                label="Grama Niladari Division (GN No. & Name)"
                required
                field={draft.form.contacts.gramaNiladhariDivision}
                needsReviewOnly={needsReviewOnly}
                onChange={(v) =>
                  mutateDraft((p) => ({
                    ...p,
                    form: {
                      ...p.form,
                      contacts: { ...p.form.contacts, gramaNiladhariDivision: v }
                    }
                  }))
                }
              />
              <ReviewTextField
                label="Student Email"
                type="email"
                field={draft.form.contacts.studentEmail}
                needsReviewOnly={needsReviewOnly}
                onChange={(v) =>
                  mutateDraft((p) => ({
                    ...p,
                    form: { ...p.form, contacts: { ...p.form.contacts, studentEmail: v } }
                  }))
                }
              />
              <ReviewTextField
                label="Student Mobile Number"
                required
                field={draft.form.contacts.studentMobileNumber}
                needsReviewOnly={needsReviewOnly}
                onChange={(v) =>
                  mutateDraft((p) => ({
                    ...p,
                    form: {
                      ...p.form,
                      contacts: { ...p.form.contacts, studentMobileNumber: v }
                    }
                  }))
                }
              />
              <ReviewTextField
                label="Home Telephone Number"
                field={draft.form.contacts.homeTelephoneNumber}
                needsReviewOnly={needsReviewOnly}
                onChange={(v) =>
                  mutateDraft((p) => ({
                    ...p,
                    form: {
                      ...p.form,
                      contacts: { ...p.form.contacts, homeTelephoneNumber: v }
                    }
                  }))
                }
              />
              <ReviewSelectField
                label="Mode of Travel to School"
                required
                field={draft.form.contacts.modeOfTravel}
                options={TRAVEL_MODE_OPTIONS}
                needsReviewOnly={needsReviewOnly}
                onChange={(v) =>
                  mutateDraft((p) => ({
                    ...p,
                    form: { ...p.form, contacts: { ...p.form.contacts, modeOfTravel: v } }
                  }))
                }
              />
              {getFieldValue(draft.form.contacts.modeOfTravel) === 'Other' ? (
                <ReviewTextField
                  label="Mode of Travel (Other)"
                  field={draft.form.contacts.modeOfTravelOther}
                  needsReviewOnly={needsReviewOnly}
                  onChange={(v) =>
                    mutateDraft((p) => ({
                      ...p,
                      form: { ...p.form, contacts: { ...p.form.contacts, modeOfTravelOther: v } }
                    }))
                  }
                />
              ) : null}
              <ReviewTextField
                label="Distance to School (km)"
                required
                field={draft.form.contacts.distanceToSchoolKm}
                needsReviewOnly={needsReviewOnly}
                onChange={(v) =>
                  mutateDraft((p) => ({
                    ...p,
                    form: {
                      ...p.form,
                      contacts: { ...p.form.contacts, distanceToSchoolKm: v }
                    }
                  }))
                }
              />
            </Card>
          ) : null}

          {/* SECTION 3 & 5: GUARDIANS & SIBLINGS */}
          {activeSection === 'guardians_siblings' ? (
            <div className="space-y-5">
              {(['guardian1', 'guardian2'] as const).map((gKey, idx) => {
                const guardian = draft.form.guardiansAndSiblings[gKey];
                const isRequired = idx === 0;
                return (
                  <Card key={gKey} className="p-6 space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-slate-900">
                        Guardian {idx + 1} {idx === 1 ? '(Optional)' : ''}
                      </h3>
                      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-700">
                        <label className="inline-flex items-center gap-1.5 cursor-pointer font-medium">
                          <input
                            type="radio"
                            name="primary-guardian-exclusive"
                            checked={Boolean(getFieldValue(guardian.isPrimaryGuardian))}
                            onChange={() => setPrimaryGuardianExclusive(gKey)}
                          />
                          Primary Guardian (Select ONE)
                        </label>
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(getFieldValue(guardian.isLegalGuardian))}
                            onChange={(e) =>
                              updateGuardian(gKey, (g) => ({
                                ...g,
                                isLegalGuardian: applyUserCorrection(
                                  g.isLegalGuardian,
                                  e.target.checked
                                )
                              }))
                            }
                          />
                          Legal Guardian
                        </label>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <ReviewSelectField
                        label="Title"
                        required={isRequired}
                        field={guardian.title}
                        options={GUARDIAN_TITLE_OPTIONS}
                        needsReviewOnly={needsReviewOnly}
                        onChange={(v) => updateGuardian(gKey, (g) => ({ ...g, title: v }))}
                      />
                      {getFieldValue(guardian.title) === 'Other' ? (
                        <ReviewTextField
                          label="Title (Other)"
                          field={guardian.titleOther}
                          needsReviewOnly={needsReviewOnly}
                          onChange={(v) => updateGuardian(gKey, (g) => ({ ...g, titleOther: v }))}
                        />
                      ) : null}
                      <ReviewTextField
                        label="Full Name"
                        required={isRequired}
                        field={guardian.fullName}
                        needsReviewOnly={needsReviewOnly}
                        onChange={(v) => updateGuardian(gKey, (g) => ({ ...g, fullName: v }))}
                      />
                      <ReviewRadioGroup
                        label="Relationship to Student"
                        name={`${gKey}-relationship`}
                        required={isRequired}
                        field={guardian.relationshipToStudent}
                        options={GUARDIAN_RELATIONSHIP_OPTIONS}
                        needsReviewOnly={needsReviewOnly}
                        onChange={(v) =>
                          updateGuardian(gKey, (g) => ({ ...g, relationshipToStudent: v }))
                        }
                      />
                      {getFieldValue(guardian.relationshipToStudent) === 'Other' ? (
                        <ReviewTextField
                          label="Relationship (Other)"
                          field={guardian.relationshipOther}
                          needsReviewOnly={needsReviewOnly}
                          onChange={(v) =>
                            updateGuardian(gKey, (g) => ({ ...g, relationshipOther: v }))
                          }
                        />
                      ) : null}
                      <ReviewTextField
                        label="NIC / ID Number"
                        required={isRequired}
                        field={guardian.nicOrIdNumber}
                        needsReviewOnly={needsReviewOnly}
                        onChange={(v) => updateGuardian(gKey, (g) => ({ ...g, nicOrIdNumber: v }))}
                      />
                      <ReviewTextField
                        label="Contact Number"
                        required={isRequired}
                        field={guardian.contactNumber}
                        needsReviewOnly={needsReviewOnly}
                        onChange={(v) => updateGuardian(gKey, (g) => ({ ...g, contactNumber: v }))}
                      />
                      <ReviewTextField
                        label="Email"
                        type="email"
                        field={guardian.email}
                        needsReviewOnly={needsReviewOnly}
                        onChange={(v) => updateGuardian(gKey, (g) => ({ ...g, email: v }))}
                      />
                      <ReviewTextField
                        label="Occupation"
                        required={isRequired}
                        field={guardian.occupation}
                        needsReviewOnly={needsReviewOnly}
                        onChange={(v) => updateGuardian(gKey, (g) => ({ ...g, occupation: v }))}
                      />
                      <ReviewBooleanRadio
                        label="Address same as student?"
                        name={`${gKey}-same-addr`}
                        field={guardian.addressSameAsStudent}
                        needsReviewOnly={needsReviewOnly}
                        onChange={(v) =>
                          updateGuardian(gKey, (g) => ({ ...g, addressSameAsStudent: v }))
                        }
                      />
                      {getFieldValue(guardian.addressSameAsStudent) === false ? (
                        <>
                          <ReviewTextField
                            label="Address Line 1"
                            required
                            field={guardian.addressLine1}
                            needsReviewOnly={needsReviewOnly}
                            onChange={(v) =>
                              updateGuardian(gKey, (g) => ({ ...g, addressLine1: v }))
                            }
                          />
                          <ReviewTextField
                            label="Address Line 2"
                            field={guardian.addressLine2}
                            needsReviewOnly={needsReviewOnly}
                            onChange={(v) =>
                              updateGuardian(gKey, (g) => ({ ...g, addressLine2: v }))
                            }
                          />
                        </>
                      ) : null}
                    </div>
                  </Card>
                );
              })}

              <Card className="p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-4">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Sibling Information (Max 4)
                    </h3>
                    <div className="w-44">
                      <ReviewBooleanRadio
                        label="Siblings available?"
                        name="siblings-available"
                        field={draft.form.guardiansAndSiblings.siblingsAvailable}
                        onChange={(v) =>
                          mutateDraft((p) => ({
                            ...p,
                            form: {
                              ...p.form,
                              guardiansAndSiblings: {
                                ...p.form.guardiansAndSiblings,
                                siblingsAvailable: v
                              }
                            }
                          }))
                        }
                      />
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={draft.form.guardiansAndSiblings.siblings.length >= 4}
                    onClick={() =>
                      mutateDraft((p) => ({
                        ...p,
                        form: {
                          ...p.form,
                          guardiansAndSiblings: {
                            ...p.form.guardiansAndSiblings,
                            siblingsAvailable: applyUserCorrection(
                              p.form.guardiansAndSiblings.siblingsAvailable,
                              true
                            ),
                            siblings: [
                              ...p.form.guardiansAndSiblings.siblings,
                              createEmptySibling(p.form.guardiansAndSiblings.siblings.length + 1)
                            ]
                          }
                        }
                      }))
                    }
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Sibling
                  </Button>
                </div>

                {draft.form.guardiansAndSiblings.siblings.map((sibling, idx) => (
                  <div
                    key={sibling.number}
                    className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-forest-900">
                        Sibling #{idx + 1}
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-rose-600"
                        onClick={() =>
                          mutateDraft((p) => ({
                            ...p,
                            form: {
                              ...p.form,
                              guardiansAndSiblings: {
                                ...p.form.guardiansAndSiblings,
                                siblings: p.form.guardiansAndSiblings.siblings
                                  .filter((_, sIdx) => sIdx !== idx)
                                  .map((s, sIdx) => ({ ...s, number: sIdx + 1 }))
                              }
                            }
                          }))
                        }
                      >
                        Remove
                      </Button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <ReviewTextField
                        label="Full Name of Sibling"
                        field={sibling.fullName}
                        needsReviewOnly={needsReviewOnly}
                        onChange={(v) =>
                          mutateDraft((p) => {
                            const next = [...p.form.guardiansAndSiblings.siblings];
                            next[idx] = { ...sibling, fullName: v };
                            return {
                              ...p,
                              form: {
                                ...p.form,
                                guardiansAndSiblings: {
                                  ...p.form.guardiansAndSiblings,
                                  siblings: next
                                }
                              }
                            };
                          })
                        }
                      />
                      <ReviewTextField
                        label="Date of Birth"
                        type="date"
                        field={sibling.dateOfBirth}
                        needsReviewOnly={needsReviewOnly}
                        onChange={(v) =>
                          mutateDraft((p) => {
                            const next = [...p.form.guardiansAndSiblings.siblings];
                            next[idx] = { ...sibling, dateOfBirth: v };
                            return {
                              ...p,
                              form: {
                                ...p.form,
                                guardiansAndSiblings: {
                                  ...p.form.guardiansAndSiblings,
                                  siblings: next
                                }
                              }
                            };
                          })
                        }
                      />
                      <ReviewTextField
                        label="Grade"
                        field={sibling.grade}
                        needsReviewOnly={needsReviewOnly}
                        onChange={(v) =>
                          mutateDraft((p) => {
                            const next = [...p.form.guardiansAndSiblings.siblings];
                            next[idx] = { ...sibling, grade: v };
                            return {
                              ...p,
                              form: {
                                ...p.form,
                                guardiansAndSiblings: {
                                  ...p.form.guardiansAndSiblings,
                                  siblings: next
                                }
                              }
                            };
                          })
                        }
                      />
                      <ReviewTextField
                        label="School Currently Attending"
                        field={sibling.schoolCurrentlyAttending}
                        needsReviewOnly={needsReviewOnly}
                        onChange={(v) =>
                          mutateDraft((p) => {
                            const next = [...p.form.guardiansAndSiblings.siblings];
                            next[idx] = { ...sibling, schoolCurrentlyAttending: v };
                            return {
                              ...p,
                              form: {
                                ...p.form,
                                guardiansAndSiblings: {
                                  ...p.form.guardiansAndSiblings,
                                  siblings: next
                                }
                              }
                            };
                          })
                        }
                      />
                      <ReviewTextField
                        label="Admission No. (if this school)"
                        field={sibling.admissionNumber}
                        needsReviewOnly={needsReviewOnly}
                        onChange={(v) =>
                          mutateDraft((p) => {
                            const next = [...p.form.guardiansAndSiblings.siblings];
                            next[idx] = { ...sibling, admissionNumber: v };
                            return {
                              ...p,
                              form: {
                                ...p.form,
                                guardiansAndSiblings: {
                                  ...p.form.guardiansAndSiblings,
                                  siblings: next
                                }
                              }
                            };
                          })
                        }
                      />
                    </div>
                  </div>
                ))}
              </Card>
            </div>
          ) : null}

          {/* SECTION 4: SPECIAL NEEDS */}
          {activeSection === 'special_needs' ? (
            <Card className="p-6 space-y-4">
              <div className="max-w-xs">
                <ReviewBooleanRadio
                  label="Has Special Educational Needs?"
                  name="special-needs"
                  required
                  field={draft.form.specialNeeds.hasSpecialEducationalNeeds}
                  onChange={(v) =>
                    mutateDraft((p) => ({
                      ...p,
                      form: {
                        ...p.form,
                        specialNeeds: { ...p.form.specialNeeds, hasSpecialEducationalNeeds: v }
                      }
                    }))
                  }
                />
              </div>
              <ReviewTextField
                label="Disability / Condition / Support Needed"
                required={getFieldValue(draft.form.specialNeeds.hasSpecialEducationalNeeds) === true}
                field={draft.form.specialNeeds.conditionOrSupportDetails}
                needsReviewOnly={needsReviewOnly}
                onChange={(v) =>
                  mutateDraft((p) => ({
                    ...p,
                    form: {
                      ...p.form,
                      specialNeeds: { ...p.form.specialNeeds, conditionOrSupportDetails: v }
                    }
                  }))
                }
              />
            </Card>
          ) : null}

          {/* SECTION 5: SOCIOECONOMIC */}
          {activeSection === 'socioeconomic' ? (
            <div className="space-y-5">
              <Card className="p-6 space-y-5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <ReviewRadioGroup
                    label="Household Income Status"
                    name="income-status"
                    required
                    field={draft.form.socioeconomic.householdIncomeStatus}
                    options={HOUSEHOLD_INCOME_OPTIONS}
                    needsReviewOnly={needsReviewOnly}
                    onChange={(v) =>
                      mutateDraft((p) => ({
                        ...p,
                        form: {
                          ...p.form,
                          socioeconomic: { ...p.form.socioeconomic, householdIncomeStatus: v }
                        }
                      }))
                    }
                  />
                  <ReviewTextField
                    label="Household Size (No. of family members)"
                    required
                    field={draft.form.socioeconomic.householdSize}
                    needsReviewOnly={needsReviewOnly}
                    onChange={(v) =>
                      mutateDraft((p) => ({
                        ...p,
                        form: {
                          ...p.form,
                          socioeconomic: { ...p.form.socioeconomic, householdSize: v }
                        }
                      }))
                    }
                  />
                </div>

                <div>
                  <p className="text-xs font-semibold text-slate-800 mb-2">
                    Programmes / Benefits Received
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {WELFARE_PROGRAMMES.map((prog) => {
                      const field = draft.form.socioeconomic[prog.key];
                      return (
                        <label
                          key={prog.key}
                          className="flex items-center gap-2 text-xs text-slate-700 p-2.5 rounded-lg border border-slate-200 cursor-pointer hover:bg-forest-50/40"
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(getFieldValue(field))}
                            onChange={(e) =>
                              mutateDraft((p) => ({
                                ...p,
                                form: {
                                  ...p.form,
                                  socioeconomic: {
                                    ...p.form.socioeconomic,
                                    [prog.key]: applyUserCorrection(field, e.target.checked)
                                  }
                                }
                              }))
                            }
                          />
                          {prog.label}
                        </label>
                      );
                    })}
                  </div>
                </div>
              </Card>

              <Card className="p-6 space-y-4">
                <h3 className="text-sm font-semibold text-slate-900">
                  Source PDF Sign-Off &amp; Office Audit (Reference Only)
                </h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <ReviewTextField
                    label="Name of Parent / Guardian"
                    field={draft.form.sourceAudit.parentOrGuardianName}
                    onChange={(v) =>
                      mutateDraft((p) => ({
                        ...p,
                        form: {
                          ...p.form,
                          sourceAudit: { ...p.form.sourceAudit, parentOrGuardianName: v }
                        }
                      }))
                    }
                  />
                  <ReviewTextField
                    label="Signed Date"
                    type="date"
                    field={draft.form.sourceAudit.signedDate}
                    onChange={(v) =>
                      mutateDraft((p) => ({
                        ...p,
                        form: {
                          ...p.form,
                          sourceAudit: { ...p.form.sourceAudit, signedDate: v }
                        }
                      }))
                    }
                  />
                  <ReviewTextField
                    label="Checked By"
                    field={draft.form.sourceAudit.checkedBy}
                    onChange={(v) =>
                      mutateDraft((p) => ({
                        ...p,
                        form: {
                          ...p.form,
                          sourceAudit: { ...p.form.sourceAudit, checkedBy: v }
                        }
                      }))
                    }
                  />
                  <ReviewTextField
                    label="Entered By"
                    field={draft.form.sourceAudit.enteredBy}
                    onChange={(v) =>
                      mutateDraft((p) => ({
                        ...p,
                        form: {
                          ...p.form,
                          sourceAudit: { ...p.form.sourceAudit, enteredBy: v }
                        }
                      }))
                    }
                  />
                  <ReviewTextField
                    label="Entered Date"
                    type="date"
                    field={draft.form.sourceAudit.enteredDate}
                    onChange={(v) =>
                      mutateDraft((p) => ({
                        ...p,
                        form: {
                          ...p.form,
                          sourceAudit: { ...p.form.sourceAudit, enteredDate: v }
                        }
                      }))
                    }
                  />
                  <div className="flex flex-col justify-end gap-2 text-xs text-slate-700 pb-1">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(getFieldValue(draft.form.sourceAudit.signaturePresent))}
                        onChange={(e) =>
                          mutateDraft((p) => ({
                            ...p,
                            form: {
                              ...p.form,
                              sourceAudit: {
                                ...p.form.sourceAudit,
                                signaturePresent: applyUserCorrection(
                                  p.form.sourceAudit.signaturePresent,
                                  e.target.checked
                                )
                              }
                            }
                          }))
                        }
                      />
                      Parent / Guardian Signature Present
                    </label>
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(
                          getFieldValue(draft.form.sourceAudit.principalSignaturePresent)
                        )}
                        onChange={(e) =>
                          mutateDraft((p) => ({
                            ...p,
                            form: {
                              ...p.form,
                              sourceAudit: {
                                ...p.form.sourceAudit,
                                principalSignaturePresent: applyUserCorrection(
                                  p.form.sourceAudit.principalSignaturePresent,
                                  e.target.checked
                                )
                              }
                            }
                          }))
                        }
                      />
                      Principal&apos;s Signature Present
                    </label>
                  </div>
                </div>
              </Card>
            </div>
          ) : null}

          {/* Section Footer Controls */}
          <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={activeSectionIdx <= 0}
                onClick={() => {
                  const prev = ADMISSION_SECTIONS[activeSectionIdx - 1];
                  if (prev) setActiveSection(prev.id);
                }}
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Previous Section
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={activeSectionIdx >= ADMISSION_SECTIONS.length - 1}
                onClick={() => {
                  const next = ADMISSION_SECTIONS[activeSectionIdx + 1];
                  if (next) setActiveSection(next.id);
                }}
              >
                Next Section
                <ChevronRight className="w-3.5 h-3.5" />
              </Button>
            </div>

            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleConfirmSection('awaiting_review')}
              >
                Mark Awaiting Review
              </Button>
              <Button
                size="sm"
                onClick={() => void handleConfirmSection('ready_to_apply')}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                Confirm Section Ready
              </Button>
            </div>
          </Card>
        </div>

        {showSplitViewer ? (
          <div className="xl:col-span-5">
            <SplitDocumentViewer pages={draft.pages} />
          </div>
        ) : null}
      </div>

      {showDocsModal ? (
        <DocumentPreviewModal
          studentName={displayName}
          pages={draft.pages}
          onClose={() => setShowDocsModal(false)}
        />
      ) : null}
    </div>
  );
}
