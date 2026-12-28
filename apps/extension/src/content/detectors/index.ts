import type { SectionId } from '@formflow/shared-types';
import type { ControlDiagnosticInfo } from '../../messaging';

export interface DetectedFormControl extends ControlDiagnosticInfo {
  element: HTMLElement;
}

function buildUniqueSelector(el: HTMLElement, index: number): string {
  if (el.id) {
    return `#${CSS?.escape ? CSS.escape(el.id) : el.id}`;
  }
  const name = el.getAttribute('name');
  if (name) {
    return `${el.tagName.toLowerCase()}[name="${name.replace(/"/g, '\\"')}"]`;
  }
  return `${el.tagName.toLowerCase()}[data-formflow-idx="${index}"]`;
}

function resolveAssociatedLabel(el: HTMLElement, root: Document | Element): string {
  const ariaLabel = el.getAttribute('aria-label');
  if (ariaLabel && ariaLabel.trim()) return ariaLabel.trim();

  const labelledBy = el.getAttribute('aria-labelledby');
  if (labelledBy) {
    const labelEl = (root instanceof Document ? root : document).getElementById(labelledBy);
    if (labelEl?.textContent?.trim()) return labelEl.textContent.trim();
  }

  if (el.id) {
    const explicitLabel = root.querySelector(`label[for="${el.id.replace(/"/g, '\\"')}"]`);
    if (explicitLabel?.textContent?.trim()) return explicitLabel.textContent.trim();
  }

  const wrappingLabel = el.closest('label');
  if (wrappingLabel?.textContent?.trim()) {
    return wrappingLabel.textContent.trim().replace(/\s+/g, ' ');
  }

  const prev = el.previousElementSibling;
  if (prev && (prev.tagName === 'LABEL' || prev.tagName === 'SPAN')) {
    if (prev.textContent?.trim()) return prev.textContent.trim().replace(/\s+/g, ' ');
  }

  const parentRow = el.closest('.form-group, .field, tr, [class*="row"], [class*="col"]');
  if (parentRow) {
    const labelInRow = parentRow.querySelector('label, th');
    if (labelInRow?.textContent?.trim()) {
      return labelInRow.textContent.trim().replace(/\s+/g, ' ');
    }
  }

  const placeholder = el.getAttribute('placeholder');
  if (placeholder?.trim()) return placeholder.trim();

  return el.getAttribute('name') || el.id || '';
}

function isElementVisible(el: HTMLElement): boolean {
  if (el.getAttribute('type') === 'hidden') return false;
  if (el.hasAttribute('hidden')) return false;
  const style = window.getComputedStyle(el);
  return style.display !== 'none' && style.visibility !== 'hidden';
}

export function detectVisibleControls(root: Document | Element = document): DetectedFormControl[] {
  const elements = root.querySelectorAll(
    'input, select, textarea, [role="combobox"], [aria-haspopup="listbox"]'
  );
  const results: DetectedFormControl[] = [];

  elements.forEach((node, idx) => {
    const el = node as HTMLElement;
    if (!isElementVisible(el)) return;

    const tagName = el.tagName.toLowerCase();
    const type =
      el.getAttribute('role') === 'combobox' || el.getAttribute('aria-haspopup') === 'listbox'
        ? 'custom_dropdown'
        : el instanceof HTMLInputElement
          ? el.type || 'text'
          : tagName;

    if (type === 'submit' || type === 'button' || type === 'reset' || type === 'file') {
      return;
    }

    const selector = buildUniqueSelector(el, idx);
    const label = resolveAssociatedLabel(el, root);
    const optionCount = el instanceof HTMLSelectElement ? el.options.length : undefined;

    results.push({
      element: el,
      selector,
      tagName,
      type,
      name: (el.getAttribute('name') ?? '').trim(),
      id: (el.id ?? '').trim(),
      label,
      optionCount
    });
  });

  return results;
}

export function detectActiveEmisSection(root: Document | Element = document): SectionId | null {
  const headings = Array.from(
    root.querySelectorAll('h1, h2, h3, h4, legend, [aria-current="step"], .active')
  )
    .map((el) => (el.textContent ?? '').toLowerCase())
    .join(' ');

  if (/socioeconomic|household income|welfare|bursary/.test(headings)) return 'socioeconomic';
  if (/special needs|special educational|disability/.test(headings)) return 'special_needs';
  if (/guardian|parent|sibling/.test(headings)) return 'guardians_siblings';
  if (/contact|address|grama niladhari|divisional secretariat/.test(headings)) return 'contacts';
  if (/student identity|admission|birth detail|date of birth/.test(headings)) return 'identity';
  return null;
}
