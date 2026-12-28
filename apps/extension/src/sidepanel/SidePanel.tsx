import { useState } from 'react';
import { ADMISSION_SECTIONS, INITIAL_SECTION_STATUSES } from '@formflow/form-schema';
import type { StudentRecordSummary } from '@formflow/shared-types';
import { useEmisTabStatus } from './hooks/useEmisTabStatus';
import { Header } from './components/Header';
import { StudentSelector } from './components/StudentSelector';
import { SectionView } from './sections/SectionView';

export function SidePanel() {
  const tabStatus = useEmisTabStatus();
  const [students] = useState<StudentRecordSummary[]>([]);
  const [studentIndex, setStudentIndex] = useState(0);
  const [sectionIndex, setSectionIndex] = useState(0);
  const [feedback, setFeedback] = useState<string | null>(null);

  const currentSection = ADMISSION_SECTIONS[sectionIndex] ?? ADMISSION_SECTIONS[0]!;
  const currentStudent = students[studentIndex];
  const sectionStatuses = currentStudent?.sectionStatuses ?? INITIAL_SECTION_STATUSES;

  const handleApplyNotice = () => {
    if (!currentStudent) {
      setFeedback('Load a verified student record from FormFlow Desktop before applying.');
      return;
    }
    if (!tabStatus.authorized) {
      setFeedback('Open https://sis.emis.moe.gov.lk/ to apply the active section.');
      return;
    }
    setFeedback(`Ready to apply ${currentSection.shortTitle} fields.`);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F7F6] text-slate-900">
      <Header tabStatus={tabStatus} />
      <StudentSelector
        students={students}
        currentIndex={studentIndex}
        onSelectIndex={setStudentIndex}
      />

      <nav className="px-3 py-2 bg-white border-b border-slate-200 flex gap-1.5 overflow-x-auto">
        {ADMISSION_SECTIONS.map((section, idx) => {
          const active = idx === sectionIndex;
          return (
            <button
              key={section.id}
              type="button"
              onClick={() => {
                setSectionIndex(idx);
                setFeedback(null);
              }}
              className={`px-2.5 py-1.5 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                active
                  ? 'bg-forest-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-forest-50'
              }`}
            >
              {section.order}. {section.shortTitle}
            </button>
          );
        })}
      </nav>

      <main className="flex-1 p-3 space-y-3 overflow-y-auto">
        <SectionView section={currentSection} status={sectionStatuses[currentSection.id]} />
        {feedback ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            {feedback}
          </div>
        ) : null}
      </main>

      <footer className="p-3 bg-white border-t border-slate-200 space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={sectionIndex <= 0}
            onClick={() => setSectionIndex((i) => Math.max(0, i - 1))}
            className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            Previous Section
          </button>
          <button
            type="button"
            disabled={sectionIndex >= ADMISSION_SECTIONS.length - 1}
            onClick={() =>
              setSectionIndex((i) => Math.min(ADMISSION_SECTIONS.length - 1, i + 1))
            }
            className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
          >
            Next Section
          </button>
        </div>
        <button
          type="button"
          onClick={handleApplyNotice}
          className="w-full px-3 py-2.5 rounded-lg bg-forest-900 hover:bg-forest-800 text-white text-xs font-semibold transition-colors cursor-pointer"
        >
          Apply {currentSection.shortTitle} to EMIS
        </button>
        <p className="text-[10px] text-center text-slate-400">
          FormFlow never clicks Save as Draft or Submit automatically.
        </p>
      </footer>
    </div>
  );
}

export default SidePanel;
