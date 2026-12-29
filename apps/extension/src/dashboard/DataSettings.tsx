import { useState } from 'react';
import { createBackup, parseBackup } from '../storage/backup';
import { deleteAllRecords, mergeRecords, readAll } from '../storage/database';

const button = 'rounded border border-slate-300 bg-white px-3 py-1.5 text-sm cursor-pointer';

export function DataSettings() {
  const [message, setMessage] = useState('');
  const [confirming, setConfirming] = useState(false);

  const run = (action: () => Promise<string>) =>
    void action().then(setMessage, (error: unknown) =>
      setMessage(error instanceof Error ? error.message : 'The action failed.')
    );

  const exportData = async () => {
    const url = URL.createObjectURL(
      new Blob([createBackup(await readAll())], { type: 'application/json' })
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = `formflow-export-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return 'Export started.';
  };

  const importData = async (file: File) => {
    const records = parseBackup(await file.text());
    await mergeRecords(records);
    return `Imported ${records.students.length} student records.`;
  };

  return (
    <div className="mt-4 space-y-4 text-sm">
      <p>Exports are not encrypted and may contain student data. Store them securely.</p>
      <button type="button" className={button} onClick={() => run(exportData)}>Export data</button>
      <label className="block">
        Import a backup (records with the same ID are replaced){' '}
        <input type="file" accept=".json" onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) run(() => importData(file));
        }} />
      </label>
      <button type="button" className={button} onClick={() => {
        if (!confirming) return setConfirming(true);
        setConfirming(false);
        run(async () => {
          await deleteAllRecords();
          return 'Deleted all records in the new local storage.';
        });
      }}>
        {confirming ? 'Click again to permanently delete' : 'Delete all records'}
      </button>
      <p role="status">{message}</p>
    </div>
  );
}
