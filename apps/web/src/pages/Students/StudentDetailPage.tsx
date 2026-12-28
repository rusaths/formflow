import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  Plus,
  Save,
  Trash2,
  Upload
} from 'lucide-react';
import type { FieldValueWithMeta, ProcessingStatus, SectionId } from '@formflow/shared-types';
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

function updateMetaValue<T>(field: FieldValueWithMeta<T>, value: T | null): FieldValueWithMeta<T> {
  return {
    ...field,
    userCorrectedValue: value,
    needsReview: value === null || (typeof value === 'string' && value.trim() === '')
  };
}

function TextFieldInput({
  label,
  required,
  field,
  type = 'text',
  onChange
}: {
  label: string;
  required?: boolean;
  field: FieldValueWithMeta<string>;
  type?: 'text' | 'date' | 'email';
  onChange: (next: FieldValueWithMeta<string>) => void;
}) {
  const val = getFieldValue(field) ?? '';
  return (
    <div>
      <label className="block text-xs font-medium text-slate-700 mb-1">
        {label} {required ? <span className="text-rose-600">*</span> : null}
      </label>
      <input
        type={type}
        value={val}
        onChange={(e) => onChange(updateMetaValue(field, e.target.value || null))}
        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-forest-700/20 focus:border-forest-700"
      />
      {field.ocrRawValue !== null ? (
        <p className="text-[11px] text-slate-400 mt-1">OCR raw: {field.ocrRawValue}</p>
      ) : null}
    </div>
  );
}

function SelectFieldInput<T extends string>({
  label,
  required,
  field,
  options,
  onChange
}: {
  label: string;
  required?: boolean;
  field: FieldValueWithMeta<T>;
  options: readonly T[];
  onChange: (next: FieldValueWithMeta<T>) => void;
}) {
  const val = getFieldValue(field) ?? '';
  return (
    <div>
      <label className="block text-xs font-medium text-slate-700 mb-1">
        {label} {required ? <span className="text-rose-600">*</span> : null}
      </label>
      <select
        value={val}
        onChange={(e) =>
          onChange(updateMetaValue(field, (e.target.value || null) as T | null))
        }
        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-forest-700/20 focus:border-forest-700"
      >
        <option value="">Select...</option>
        {options.map((opt) => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
      </select>
    </div>
  );
}

export function StudentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const {
    studentRecords,
    batches,
    updateStudent,
    deleteStudent,
    attachDocumentToStudent
  } = useAppStore();

  const existing = studentRecords.find((s) => s.id === id);
  const [draft, setDraft] = useState<StudentRecord | null>(existing ?? null);
  const [activeSection, setActiveSection] = useState<SectionId>('identity');
  const [saveBanner, setSaveBanner] = useState<string | null>(null);
  const [showDocs, setShowDocs] = useState(false);

  useEffect(() => {
    if (existing) {
      setDraft(existing);
    }
  }, [existing]);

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

  const handleSave = async () => {
    const saved = await updateStudent(draft);
    setDraft(saved);
    setSaveBanner('Changes saved to persistent storage.');
    setTimeout(() => setSaveBanner(null), 3000);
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
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            form: {
              ...prev.form,
              guardiansAndSiblings: {
                ...prev.form.guardiansAndSiblings,
                [key]: updater(prev.form.guardiansAndSiblings[key])
              }
            }
          }
        : prev
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4">
        <Link
          to="/students"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-forest-900 hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Back to Student Records
        </Link>
        <div className="flex items-center gap-2">
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer">
            <Upload className="w-3.5 h-3.5" />
            Attach Page / PDF
            <input
              type="file"
              accept="image/jpeg,image/png,application/pdf"
              multiple
              className="hidden"
              onChange={(e) => void handleFileUpload(e.target.files)}
            />
          </label>
          <Button variant="secondary" size="sm" onClick={() => setShowDocs(true)}>
            <Eye className="w-3.5 h-3.5" />
            Documents ({draft.pages.length})
          </Button>
          <Button variant="danger" size="sm" onClick={() => void handleDelete()}>
            <Trash2 className="w-3.5 h-3.5" />
            Delete
          </Button>
          <Button size="sm" onClick={() => void handleSave()}>
            <Save className="w-3.5 h-3.5" />
            Save Corrections
          </Button>
        </div>
      </div>

      <PageHeader
        title={displayName}
        subtitle={`Record ID: ${draft.id} · ${draft.pages.length} page(s) attached`}
        actions={
          <div className="flex items-center gap-2">
            <select
              aria-label="Assigned Batch"
              value={draft.batchId ?? ''}
              onChange={(e) =>
                setDraft({ ...draft, batchId: e.target.value || null })
              }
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
                setDraft({
                  ...draft,
                  processingStatus: e.target.value as ProcessingStatus
                })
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

      <div className="flex flex-wrap gap-2">
        {ADMISSION_SECTIONS.map((sec) => {
          const active = sec.id === activeSection;
          return (
            <button
              key={sec.id}
              type="button"
              onClick={() => setActiveSection(sec.id)}
              className={`px-3.5 py-2 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                active
                  ? 'bg-forest-900 text-white'
                  : 'bg-white border border-slate-200 text-slate-700 hover:bg-forest-50'
              }`}
            >
              {sec.order}. {sec.shortTitle}
            </button>
          );
        })}
      </div>

      {sectionIssues.length > 0 ? (
        <Card className="p-4 border-amber-200 bg-amber-50/60">
          <div className="flex items-center gap-2 text-xs font-semibold text-amber-900 mb-2">
            <AlertTriangle className="w-4 h-4 text-amber-600" />
            {sectionIssues.length} validation item(s) in this section
          </div>
          <ul className="list-disc pl-5 text-xs text-amber-800 space-y-0.5">
            {sectionIssues.map((issue) => (
              <li key={issue.fieldPath}>{issue.message}</li>
            ))}
          </ul>
        </Card>
      ) : (
        <div className="flex items-center gap-2 text-xs text-emerald-700">
          <Badge tone="success">All required section fields validated</Badge>
        </div>
      )}

      {activeSection === 'identity' ? (
        <Card className="p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            <TextFieldInput
              label="School Name"
              field={draft.form.identity.schoolName}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  form: { ...draft.form, identity: { ...draft.form.identity, schoolName: v } }
                })
              }
            />
            <TextFieldInput
              label="Census / School Number"
              field={draft.form.identity.censusSchoolNumber}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  form: {
                    ...draft.form,
                    identity: { ...draft.form.identity, censusSchoolNumber: v }
                  }
                })
              }
            />
            <TextFieldInput
              label="Full Name"
              required
              field={draft.form.identity.fullName}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  form: { ...draft.form, identity: { ...draft.form.identity, fullName: v } }
                })
              }
            />
            <TextFieldInput
              label="First Name"
              required
              field={draft.form.identity.firstName}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  form: { ...draft.form, identity: { ...draft.form.identity, firstName: v } }
                })
              }
            />
            <TextFieldInput
              label="Middle Name"
              field={draft.form.identity.middleName}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  form: { ...draft.form, identity: { ...draft.form.identity, middleName: v } }
                })
              }
            />
            <TextFieldInput
              label="Last Name / Surname"
              field={draft.form.identity.lastName}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  form: { ...draft.form, identity: { ...draft.form.identity, lastName: v } }
                })
              }
            />
            <TextFieldInput
              label="Name with Initials"
              required
              field={draft.form.identity.nameWithInitials}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  form: {
                    ...draft.form,
                    identity: { ...draft.form.identity, nameWithInitials: v }
                  }
                })
              }
            />
            <TextFieldInput
              label="Previous Full Name"
              field={draft.form.identity.previousFullName}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  form: {
                    ...draft.form,
                    identity: { ...draft.form.identity, previousFullName: v }
                  }
                })
              }
            />
            <TextFieldInput
              label="Date of Birth"
              type="date"
              required
              field={draft.form.identity.dateOfBirth}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  form: { ...draft.form, identity: { ...draft.form.identity, dateOfBirth: v } }
                })
              }
            />
            <SelectFieldInput
              label="Gender"
              required
              field={draft.form.identity.gender}
              options={GENDER_OPTIONS}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  form: { ...draft.form, identity: { ...draft.form.identity, gender: v } }
                })
              }
            />
            <SelectFieldInput
              label="Ethnicity"
              field={draft.form.identity.ethnicity}
              options={ETHNICITY_OPTIONS}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  form: { ...draft.form, identity: { ...draft.form.identity, ethnicity: v } }
                })
              }
            />
            <SelectFieldInput
              label="Religion"
              required
              field={draft.form.identity.religion}
              options={RELIGION_OPTIONS}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  form: { ...draft.form, identity: { ...draft.form.identity, religion: v } }
                })
              }
            />
            <TextFieldInput
              label="NIC Number"
              field={draft.form.identity.nicNumber}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  form: { ...draft.form, identity: { ...draft.form.identity, nicNumber: v } }
                })
              }
            />
            <TextFieldInput
              label="Admission No."
              required
              field={draft.form.identity.admissionNumber}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  form: {
                    ...draft.form,
                    identity: { ...draft.form.identity, admissionNumber: v }
                  }
                })
              }
            />
            <TextFieldInput
              label="Date of Admission to School"
              type="date"
              required
              field={draft.form.identity.dateOfAdmission}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  form: {
                    ...draft.form,
                    identity: { ...draft.form.identity, dateOfAdmission: v }
                  }
                })
              }
            />
            <TextFieldInput
              label="Grade"
              required
              field={draft.form.identity.grade}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  form: { ...draft.form, identity: { ...draft.form.identity, grade: v } }
                })
              }
            />
            <TextFieldInput
              label="Academic Year"
              required
              field={draft.form.identity.academicYear}
              onChange={(v) =>
                setDraft({
                  ...draft,
                  form: { ...draft.form, identity: { ...draft.form.identity, academicYear: v } }
                })
              }
            />
          </div>

          <div className="pt-4 border-t border-slate-200 space-y-4">
            <h3 className="text-sm font-semibold text-slate-900">Birth Details</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Birth Certificate Available? <span className="text-rose-600">*</span>
                </label>
                <select
                  value={
                    getFieldValue(draft.form.identity.birthCertificateAvailable) === null
                      ? ''
                      : getFieldValue(draft.form.identity.birthCertificateAvailable)
                        ? 'yes'
                        : 'no'
                  }
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      form: {
                        ...draft.form,
                        identity: {
                          ...draft.form.identity,
                          birthCertificateAvailable: updateMetaValue(
                            draft.form.identity.birthCertificateAvailable,
                            e.target.value === '' ? null : e.target.value === 'yes'
                          )
                        }
                      }
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="">Select...</option>
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </select>
              </div>
              <TextFieldInput
                label="Birth Certificate Number"
                field={draft.form.identity.birthCertificateNumber}
                onChange={(v) =>
                  setDraft({
                    ...draft,
                    form: {
                      ...draft.form,
                      identity: { ...draft.form.identity, birthCertificateNumber: v }
                    }
                  })
                }
              />
              <TextFieldInput
                label="Age Estimation Certificate No."
                field={draft.form.identity.ageEstimationCertificateNumber}
                onChange={(v) =>
                  setDraft({
                    ...draft,
                    form: {
                      ...draft.form,
                      identity: { ...draft.form.identity, ageEstimationCertificateNumber: v }
                    }
                  })
                }
              />
              <TextFieldInput
                label="Birth Province"
                required
                field={draft.form.identity.birthProvince}
                onChange={(v) =>
                  setDraft({
                    ...draft,
                    form: { ...draft.form, identity: { ...draft.form.identity, birthProvince: v } }
                  })
                }
              />
              <TextFieldInput
                label="Birth District"
                required
                field={draft.form.identity.birthDistrict}
                onChange={(v) =>
                  setDraft({
                    ...draft,
                    form: { ...draft.form, identity: { ...draft.form.identity, birthDistrict: v } }
                  })
                }
              />
              <TextFieldInput
                label="Birth Divisional Secretariat"
                required
                field={draft.form.identity.birthDivisionalSecretariat}
                onChange={(v) =>
                  setDraft({
                    ...draft,
                    form: {
                      ...draft.form,
                      identity: { ...draft.form.identity, birthDivisionalSecretariat: v }
                    }
                  })
                }
              />
            </div>
          </div>
        </Card>
      ) : null}

      {activeSection === 'contacts' ? (
        <Card className="p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <SelectFieldInput
            label="Address Type"
            required
            field={draft.form.contacts.addressType}
            options={ADDRESS_TYPE_OPTIONS}
            onChange={(v) =>
              setDraft({
                ...draft,
                form: { ...draft.form, contacts: { ...draft.form.contacts, addressType: v } }
              })
            }
          />
          <TextFieldInput
            label="Address Line 1"
            required
            field={draft.form.contacts.addressLine1}
            onChange={(v) =>
              setDraft({
                ...draft,
                form: { ...draft.form, contacts: { ...draft.form.contacts, addressLine1: v } }
              })
            }
          />
          <TextFieldInput
            label="Address Line 2"
            field={draft.form.contacts.addressLine2}
            onChange={(v) =>
              setDraft({
                ...draft,
                form: { ...draft.form, contacts: { ...draft.form.contacts, addressLine2: v } }
              })
            }
          />
          <TextFieldInput
            label="Residence Since"
            type="date"
            required
            field={draft.form.contacts.residenceSince}
            onChange={(v) =>
              setDraft({
                ...draft,
                form: { ...draft.form, contacts: { ...draft.form.contacts, residenceSince: v } }
              })
            }
          />
          <TextFieldInput
            label="Postal Code"
            required
            field={draft.form.contacts.postalCode}
            onChange={(v) =>
              setDraft({
                ...draft,
                form: { ...draft.form, contacts: { ...draft.form.contacts, postalCode: v } }
              })
            }
          />
          <TextFieldInput
            label="Province"
            required
            field={draft.form.contacts.province}
            onChange={(v) =>
              setDraft({
                ...draft,
                form: { ...draft.form, contacts: { ...draft.form.contacts, province: v } }
              })
            }
          />
          <TextFieldInput
            label="District"
            required
            field={draft.form.contacts.district}
            onChange={(v) =>
              setDraft({
                ...draft,
                form: { ...draft.form, contacts: { ...draft.form.contacts, district: v } }
              })
            }
          />
          <TextFieldInput
            label="City / Town"
            required
            field={draft.form.contacts.cityOrTown}
            onChange={(v) =>
              setDraft({
                ...draft,
                form: { ...draft.form, contacts: { ...draft.form.contacts, cityOrTown: v } }
              })
            }
          />
          <TextFieldInput
            label="DS Division"
            required
            field={draft.form.contacts.divisionalSecretariat}
            onChange={(v) =>
              setDraft({
                ...draft,
                form: {
                  ...draft.form,
                  contacts: { ...draft.form.contacts, divisionalSecretariat: v }
                }
              })
            }
          />
          <TextFieldInput
            label="Grama Niladari Division (GN No. & Name)"
            required
            field={draft.form.contacts.gramaNiladhariDivision}
            onChange={(v) =>
              setDraft({
                ...draft,
                form: {
                  ...draft.form,
                  contacts: { ...draft.form.contacts, gramaNiladhariDivision: v }
                }
              })
            }
          />
          <TextFieldInput
            label="Student Email"
            type="email"
            field={draft.form.contacts.studentEmail}
            onChange={(v) =>
              setDraft({
                ...draft,
                form: { ...draft.form, contacts: { ...draft.form.contacts, studentEmail: v } }
              })
            }
          />
          <TextFieldInput
            label="Student Mobile Number"
            required
            field={draft.form.contacts.studentMobileNumber}
            onChange={(v) =>
              setDraft({
                ...draft,
                form: {
                  ...draft.form,
                  contacts: { ...draft.form.contacts, studentMobileNumber: v }
                }
              })
            }
          />
          <TextFieldInput
            label="Home Telephone Number"
            field={draft.form.contacts.homeTelephoneNumber}
            onChange={(v) =>
              setDraft({
                ...draft,
                form: {
                  ...draft.form,
                  contacts: { ...draft.form.contacts, homeTelephoneNumber: v }
                }
              })
            }
          />
          <SelectFieldInput
            label="Mode of Travel to School"
            required
            field={draft.form.contacts.modeOfTravel}
            options={TRAVEL_MODE_OPTIONS}
            onChange={(v) =>
              setDraft({
                ...draft,
                form: { ...draft.form, contacts: { ...draft.form.contacts, modeOfTravel: v } }
              })
            }
          />
          <TextFieldInput
            label="Distance to School (km)"
            required
            field={draft.form.contacts.distanceToSchoolKm}
            onChange={(v) =>
              setDraft({
                ...draft,
                form: {
                  ...draft.form,
                  contacts: { ...draft.form.contacts, distanceToSchoolKm: v }
                }
              })
            }
          />
        </Card>
      ) : null}

      {activeSection === 'guardians_siblings' ? (
        <div className="space-y-6">
          {(['guardian1', 'guardian2'] as const).map((gKey, idx) => {
            const guardian = draft.form.guardiansAndSiblings[gKey];
            const isRequired = idx === 0;
            return (
              <Card key={gKey} className="p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Guardian {idx + 1} {idx === 1 ? '(Optional)' : ''}
                  </h3>
                  <div className="flex items-center gap-4 text-xs text-slate-700">
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={Boolean(getFieldValue(guardian.isPrimaryGuardian))}
                        onChange={(e) =>
                          updateGuardian(gKey, (g) => ({
                            ...g,
                            isPrimaryGuardian: updateMetaValue(g.isPrimaryGuardian, e.target.checked)
                          }))
                        }
                      />
                      Primary Guardian
                    </label>
                    <label className="inline-flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={Boolean(getFieldValue(guardian.isLegalGuardian))}
                        onChange={(e) =>
                          updateGuardian(gKey, (g) => ({
                            ...g,
                            isLegalGuardian: updateMetaValue(g.isLegalGuardian, e.target.checked)
                          }))
                        }
                      />
                      Legal Guardian
                    </label>
                  </div>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  <SelectFieldInput
                    label="Title"
                    required={isRequired}
                    field={guardian.title}
                    options={GUARDIAN_TITLE_OPTIONS}
                    onChange={(v) => updateGuardian(gKey, (g) => ({ ...g, title: v }))}
                  />
                  <TextFieldInput
                    label="Full Name"
                    required={isRequired}
                    field={guardian.fullName}
                    onChange={(v) => updateGuardian(gKey, (g) => ({ ...g, fullName: v }))}
                  />
                  <SelectFieldInput
                    label="Relationship to Student"
                    required={isRequired}
                    field={guardian.relationshipToStudent}
                    options={GUARDIAN_RELATIONSHIP_OPTIONS}
                    onChange={(v) =>
                      updateGuardian(gKey, (g) => ({ ...g, relationshipToStudent: v }))
                    }
                  />
                  <TextFieldInput
                    label="NIC / ID Number"
                    required={isRequired}
                    field={guardian.nicOrIdNumber}
                    onChange={(v) => updateGuardian(gKey, (g) => ({ ...g, nicOrIdNumber: v }))}
                  />
                  <TextFieldInput
                    label="Contact Number"
                    required={isRequired}
                    field={guardian.contactNumber}
                    onChange={(v) => updateGuardian(gKey, (g) => ({ ...g, contactNumber: v }))}
                  />
                  <TextFieldInput
                    label="Email"
                    type="email"
                    field={guardian.email}
                    onChange={(v) => updateGuardian(gKey, (g) => ({ ...g, email: v }))}
                  />
                  <TextFieldInput
                    label="Occupation"
                    required={isRequired}
                    field={guardian.occupation}
                    onChange={(v) => updateGuardian(gKey, (g) => ({ ...g, occupation: v }))}
                  />
                  <label className="flex items-center gap-2 text-xs text-slate-700 pt-6">
                    <input
                      type="checkbox"
                      checked={Boolean(getFieldValue(guardian.addressSameAsStudent))}
                      onChange={(e) =>
                        updateGuardian(gKey, (g) => ({
                          ...g,
                          addressSameAsStudent: updateMetaValue(
                            g.addressSameAsStudent,
                            e.target.checked
                          )
                        }))
                      }
                    />
                    Address same as student?
                  </label>
                  {!getFieldValue(guardian.addressSameAsStudent) ? (
                    <>
                      <TextFieldInput
                        label="Address Line 1"
                        required
                        field={guardian.addressLine1}
                        onChange={(v) => updateGuardian(gKey, (g) => ({ ...g, addressLine1: v }))}
                      />
                      <TextFieldInput
                        label="Address Line 2"
                        field={guardian.addressLine2}
                        onChange={(v) => updateGuardian(gKey, (g) => ({ ...g, addressLine2: v }))}
                      />
                    </>
                  ) : null}
                </div>
              </Card>
            );
          })}

          <Card className="p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <h3 className="text-sm font-semibold text-slate-900">Sibling Information (Max 4)</h3>
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={Boolean(getFieldValue(draft.form.guardiansAndSiblings.siblingsAvailable))}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        form: {
                          ...draft.form,
                          guardiansAndSiblings: {
                            ...draft.form.guardiansAndSiblings,
                            siblingsAvailable: updateMetaValue(
                              draft.form.guardiansAndSiblings.siblingsAvailable,
                              e.target.checked
                            )
                          }
                        }
                      })
                    }
                  />
                  Siblings available
                </label>
              </div>
              <Button
                variant="secondary"
                size="sm"
                disabled={draft.form.guardiansAndSiblings.siblings.length >= 4}
                onClick={() =>
                  setDraft({
                    ...draft,
                    form: {
                      ...draft.form,
                      guardiansAndSiblings: {
                        ...draft.form.guardiansAndSiblings,
                        siblingsAvailable: updateMetaValue(
                          draft.form.guardiansAndSiblings.siblingsAvailable,
                          true
                        ),
                        siblings: [
                          ...draft.form.guardiansAndSiblings.siblings,
                          createEmptySibling(draft.form.guardiansAndSiblings.siblings.length + 1)
                        ]
                      }
                    }
                  })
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
                      setDraft({
                        ...draft,
                        form: {
                          ...draft.form,
                          guardiansAndSiblings: {
                            ...draft.form.guardiansAndSiblings,
                            siblings: draft.form.guardiansAndSiblings.siblings
                              .filter((_, sIdx) => sIdx !== idx)
                              .map((s, sIdx) => ({ ...s, number: sIdx + 1 }))
                          }
                        }
                      })
                    }
                  >
                    Remove
                  </Button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <TextFieldInput
                    label="Full Name of Sibling"
                    field={sibling.fullName}
                    onChange={(v) => {
                      const next = [...draft.form.guardiansAndSiblings.siblings];
                      next[idx] = { ...sibling, fullName: v };
                      setDraft({
                        ...draft,
                        form: {
                          ...draft.form,
                          guardiansAndSiblings: {
                            ...draft.form.guardiansAndSiblings,
                            siblings: next
                          }
                        }
                      });
                    }}
                  />
                  <TextFieldInput
                    label="Date of Birth"
                    type="date"
                    field={sibling.dateOfBirth}
                    onChange={(v) => {
                      const next = [...draft.form.guardiansAndSiblings.siblings];
                      next[idx] = { ...sibling, dateOfBirth: v };
                      setDraft({
                        ...draft,
                        form: {
                          ...draft.form,
                          guardiansAndSiblings: {
                            ...draft.form.guardiansAndSiblings,
                            siblings: next
                          }
                        }
                      });
                    }}
                  />
                  <TextFieldInput
                    label="Grade"
                    field={sibling.grade}
                    onChange={(v) => {
                      const next = [...draft.form.guardiansAndSiblings.siblings];
                      next[idx] = { ...sibling, grade: v };
                      setDraft({
                        ...draft,
                        form: {
                          ...draft.form,
                          guardiansAndSiblings: {
                            ...draft.form.guardiansAndSiblings,
                            siblings: next
                          }
                        }
                      });
                    }}
                  />
                  <TextFieldInput
                    label="School Currently Attending"
                    field={sibling.schoolCurrentlyAttending}
                    onChange={(v) => {
                      const next = [...draft.form.guardiansAndSiblings.siblings];
                      next[idx] = { ...sibling, schoolCurrentlyAttending: v };
                      setDraft({
                        ...draft,
                        form: {
                          ...draft.form,
                          guardiansAndSiblings: {
                            ...draft.form.guardiansAndSiblings,
                            siblings: next
                          }
                        }
                      });
                    }}
                  />
                  <TextFieldInput
                    label="Admission No. (if this school)"
                    field={sibling.admissionNumber}
                    onChange={(v) => {
                      const next = [...draft.form.guardiansAndSiblings.siblings];
                      next[idx] = { ...sibling, admissionNumber: v };
                      setDraft({
                        ...draft,
                        form: {
                          ...draft.form,
                          guardiansAndSiblings: {
                            ...draft.form.guardiansAndSiblings,
                            siblings: next
                          }
                        }
                      });
                    }}
                  />
                </div>
              </div>
            ))}
          </Card>
        </div>
      ) : null}

      {activeSection === 'special_needs' ? (
        <Card className="p-6 space-y-4">
          <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-800">
            <input
              type="checkbox"
              checked={Boolean(
                getFieldValue(draft.form.specialNeeds.hasSpecialEducationalNeeds)
              )}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  form: {
                    ...draft.form,
                    specialNeeds: {
                      ...draft.form.specialNeeds,
                      hasSpecialEducationalNeeds: updateMetaValue(
                        draft.form.specialNeeds.hasSpecialEducationalNeeds,
                        e.target.checked
                      )
                    }
                  }
                })
              }
            />
            Has Special Educational Needs?
          </label>
          <TextFieldInput
            label="Disability / Condition / Support Needed"
            field={draft.form.specialNeeds.conditionOrSupportDetails}
            onChange={(v) =>
              setDraft({
                ...draft,
                form: {
                  ...draft.form,
                  specialNeeds: { ...draft.form.specialNeeds, conditionOrSupportDetails: v }
                }
              })
            }
          />
        </Card>
      ) : null}

      {activeSection === 'socioeconomic' ? (
        <div className="space-y-6">
          <Card className="p-6 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <SelectFieldInput
                label="Household Income Status"
                required
                field={draft.form.socioeconomic.householdIncomeStatus}
                options={HOUSEHOLD_INCOME_OPTIONS}
                onChange={(v) =>
                  setDraft({
                    ...draft,
                    form: {
                      ...draft.form,
                      socioeconomic: { ...draft.form.socioeconomic, householdIncomeStatus: v }
                    }
                  })
                }
              />
              <TextFieldInput
                label="Household Size (No. of family members)"
                required
                field={draft.form.socioeconomic.householdSize}
                onChange={(v) =>
                  setDraft({
                    ...draft,
                    form: {
                      ...draft.form,
                      socioeconomic: { ...draft.form.socioeconomic, householdSize: v }
                    }
                  })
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
                      className="flex items-center gap-2 text-xs text-slate-700 p-2.5 rounded-lg border border-slate-200"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(getFieldValue(field))}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            form: {
                              ...draft.form,
                              socioeconomic: {
                                ...draft.form.socioeconomic,
                                [prog.key]: updateMetaValue(field, e.target.checked)
                              }
                            }
                          })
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
              Source PDF Sign-Off & Office Audit (Reference Only)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <TextFieldInput
                label="Name of Parent / Guardian"
                field={draft.form.sourceAudit.parentOrGuardianName}
                onChange={(v) =>
                  setDraft({
                    ...draft,
                    form: {
                      ...draft.form,
                      sourceAudit: { ...draft.form.sourceAudit, parentOrGuardianName: v }
                    }
                  })
                }
              />
              <TextFieldInput
                label="Signed Date"
                type="date"
                field={draft.form.sourceAudit.signedDate}
                onChange={(v) =>
                  setDraft({
                    ...draft,
                    form: {
                      ...draft.form,
                      sourceAudit: { ...draft.form.sourceAudit, signedDate: v }
                    }
                  })
                }
              />
              <TextFieldInput
                label="Checked By"
                field={draft.form.sourceAudit.checkedBy}
                onChange={(v) =>
                  setDraft({
                    ...draft,
                    form: {
                      ...draft.form,
                      sourceAudit: { ...draft.form.sourceAudit, checkedBy: v }
                    }
                  })
                }
              />
              <TextFieldInput
                label="Entered By"
                field={draft.form.sourceAudit.enteredBy}
                onChange={(v) =>
                  setDraft({
                    ...draft,
                    form: {
                      ...draft.form,
                      sourceAudit: { ...draft.form.sourceAudit, enteredBy: v }
                    }
                  })
                }
              />
              <TextFieldInput
                label="Entered Date"
                type="date"
                field={draft.form.sourceAudit.enteredDate}
                onChange={(v) =>
                  setDraft({
                    ...draft,
                    form: {
                      ...draft.form,
                      sourceAudit: { ...draft.form.sourceAudit, enteredDate: v }
                    }
                  })
                }
              />
              <div className="flex flex-col justify-end gap-2 text-xs text-slate-700 pb-1">
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(getFieldValue(draft.form.sourceAudit.signaturePresent))}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        form: {
                          ...draft.form,
                          sourceAudit: {
                            ...draft.form.sourceAudit,
                            signaturePresent: updateMetaValue(
                              draft.form.sourceAudit.signaturePresent,
                              e.target.checked
                            )
                          }
                        }
                      })
                    }
                  />
                  Parent / Guardian Signature Present
                </label>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={Boolean(
                      getFieldValue(draft.form.sourceAudit.principalSignaturePresent)
                    )}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        form: {
                          ...draft.form,
                          sourceAudit: {
                            ...draft.form.sourceAudit,
                            principalSignaturePresent: updateMetaValue(
                              draft.form.sourceAudit.principalSignaturePresent,
                              e.target.checked
                            )
                          }
                        }
                      })
                    }
                  />
                  Principal&apos;s Signature Present
                </label>
              </div>
            </div>
          </Card>
        </div>
      ) : null}

      {showDocs ? (
        <DocumentPreviewModal
          studentName={displayName}
          pages={draft.pages}
          onClose={() => setShowDocs(false)}
        />
      ) : null}
    </div>
  );
}
