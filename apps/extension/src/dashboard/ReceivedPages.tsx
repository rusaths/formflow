import { useEffect, useState } from 'react';
import { readAll } from '../storage/database';

export function ReceivedPages() {
  const [pages, setPages] = useState<Array<Record<string, unknown>>>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    void readAll().then((records) => setPages(records.documents), () => setError('Could not read local storage.'));
  }, []);

  return (
    <div className="mt-4 text-sm">
      <p>{error || `${pages.length} scanned pages stored. Text recognition and record creation are not built yet.`}</p>
      <div className="mt-3 flex flex-wrap gap-3">
        {pages.filter((page) => String(page.dataUrl).startsWith('data:image/')).map((page) => (
          <img key={String(page.key)} src={String(page.dataUrl)} alt="Scanned page" className="w-48 border" />
        ))}
      </div>
    </div>
  );
}
