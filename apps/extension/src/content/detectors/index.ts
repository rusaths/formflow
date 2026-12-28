export interface DetectedFormControl {
  tagName: string;
  type: string;
  name: string;
  id: string;
  label: string;
}

export function detectVisibleControls(root: Document | Element = document): DetectedFormControl[] {
  const elements = root.querySelectorAll('input, select, textarea');
  const results: DetectedFormControl[] = [];

  elements.forEach((el) => {
    const htmlEl = el as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
    if (htmlEl.type === 'hidden') return;
    results.push({
      tagName: htmlEl.tagName.toLowerCase(),
      type: htmlEl.type || htmlEl.tagName.toLowerCase(),
      name: htmlEl.name ?? '',
      id: htmlEl.id ?? '',
      label: htmlEl.getAttribute('aria-label') ?? ''
    });
  });

  return results;
}
