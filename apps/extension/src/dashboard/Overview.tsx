import { useEffect, useState } from 'react';
import { readAll } from '../storage/database';

const STEPS = [
  ['#pairing', 'Connect your phone', 'Show a QR code and scan it with the phone camera.'],
  ['#pairing', 'Scan the form', 'Capture each page and send it. Keep the Connect phone view open.'],
  ['#records', 'Review and save', 'Check every field against the scanned page.'],
  ['', 'Fill EMIS', 'Open the side panel on the EMIS site and apply one section at a time.']
] as const;

export function Overview() {
  const [counts, setCounts] = useState<{ pages: number; students: number } | null>(null);

  useEffect(() => {
    void readAll().then(
      (records) => setCounts({ pages: records.documents.length, students: records.students.length }),
      () => setCounts(null)
    );
  }, []);

  return (
    <div className="mt-4 max-w-xl text-sm">
      {counts && (
        <p className="text-slate-600">
          {counts.pages} scanned pages and {counts.students} student records are stored on this computer.
        </p>
      )}
      <ol className="mt-4 divide-y divide-slate-200 border-y border-slate-200">
        {STEPS.map(([href, title, detail], index) => (
          <li key={title} className="flex gap-4 py-4">
            <span className="text-2xl font-semibold text-forest-900 w-6">{index + 1}</span>
            <span>
              {href ? <a href={href} className="font-medium underline">{title}</a> : <strong className="font-medium">{title}</strong>}
              <span className="block text-slate-600">{detail}</span>
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
