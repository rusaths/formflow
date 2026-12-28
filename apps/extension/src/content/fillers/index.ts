import type { SectionId } from '@formflow/shared-types';
import {
  getDependentChainsForSection,
  getFieldSpecsForSection,
  type FieldMappingSpec
} from '@formflow/field-mapping';
import type { FieldApplyResult, SectionApplySummary } from '../../messaging';
import { detectVisibleControls, type DetectedFormControl } from '../detectors';
import { resolveFieldMatch } from '../mappers';
import { verifyControlValue } from '../validators';

export function dispatchControlledEvents(element: HTMLElement): void {
  element.dispatchEvent(new Event('input', { bubbles: true }));
  element.dispatchEvent(new Event('change', { bubbles: true }));
  element.dispatchEvent(new Event('blur', { bubbles: true }));
}

function setNativeValue(element: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  const proto =
    element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
  const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
  if (descriptor?.set) {
    descriptor.set.call(element, value);
  } else {
    element.value = value;
  }
  dispatchControlledEvents(element);
}

function normalizeText(val: string): string {
  return val.trim().toLowerCase().replace(/\s+/g, ' ');
}

function findExactSelectOption(
  select: HTMLSelectElement,
  targetText: string
): { option: HTMLOptionElement | null; ambiguous: boolean } {
  const target = normalizeText(targetText);
  const options = Array.from(select.options).filter((opt) => !opt.disabled && opt.value !== '');

  const exact = options.filter(
    (opt) => normalizeText(opt.textContent ?? '') === target || normalizeText(opt.value) === target
  );
  if (exact.length === 1) return { option: exact[0]!, ambiguous: false };
  if (exact.length > 1) return { option: null, ambiguous: true };

  // Never pick approximate match when multiple options contain target
  const partial = options.filter((opt) => normalizeText(opt.textContent ?? '').includes(target));
  if (partial.length === 1) return { option: partial[0]!, ambiguous: false };
  if (partial.length > 1) return { option: null, ambiguous: true };

  return { option: null, ambiguous: false };
}

async function waitForSelectOptions(
  select: HTMLSelectElement,
  timeoutMs = 3500
): Promise<boolean> {
  const hasRealOptions = () =>
    Array.from(select.options).some((opt) => opt.value !== '' && !opt.disabled);
  if (hasRealOptions()) return true;

  return new Promise((resolve) => {
    const start = Date.now();
    const timer = setInterval(() => {
      if (hasRealOptions()) {
        clearInterval(timer);
        resolve(true);
      } else if (Date.now() - start >= timeoutMs) {
        clearInterval(timer);
        resolve(false);
      }
    }, 150);
  });
}

async function fillSingleControl(
  spec: FieldMappingSpec,
  rawVal: string | boolean,
  controls: DetectedFormControl[],
  manualOverrides: Record<string, string>,
  allowOverwrite: boolean,
  root: Document | Element
): Promise<FieldApplyResult> {
  const match = resolveFieldMatch(spec, controls, manualOverrides, root);

  if (match.status === 'unmapped' || !match.control) {
    return {
      fieldKey: spec.fieldKey,
      label: spec.label,
      status: 'unmapped',
      selector: null,
      expectedValue: rawVal,
      actualValue: null,
      message: `No matching EMIS control found for "${spec.label}". Set a manual selector override.`
    };
  }

  if (match.status === 'ambiguous') {
    return {
      fieldKey: spec.fieldKey,
      label: spec.label,
      status: 'ambiguous_mapping',
      selector: null,
      expectedValue: rawVal,
      actualValue: null,
      message: `Multiple controls matched "${spec.label}". Specify manual mapping override.`
    };
  }

  const el = match.control.element;
  const selector = match.control.selector;

  // --- SELECT ELEMENT ---
  if (el instanceof HTMLSelectElement) {
    const desired = String(rawVal);
    if (!allowOverwrite && el.value && el.value.trim() !== '') {
      return {
        fieldKey: spec.fieldKey,
        label: spec.label,
        status: 'skipped_existing_value',
        selector,
        expectedValue: desired,
        actualValue: el.value,
        message: 'Existing selection preserved (enable overwrite to replace).'
      };
    }

    if (spec.dependsOn) {
      const ready = await waitForSelectOptions(el);
      if (!ready) {
        return {
          fieldKey: spec.fieldKey,
          label: spec.label,
          status: 'dependency_timeout',
          selector,
          expectedValue: desired,
          actualValue: el.value,
          message: `Dependent options for "${spec.label}" did not load in time.`
        };
      }
    }

    const found = findExactSelectOption(el, desired);
    if (found.ambiguous) {
      return {
        fieldKey: spec.fieldKey,
        label: spec.label,
        status: 'ambiguous_option',
        selector,
        expectedValue: desired,
        actualValue: el.value,
        message: `Multiple dropdown options matched "${desired}". Select manually.`
      };
    }
    if (!found.option) {
      return {
        fieldKey: spec.fieldKey,
        label: spec.label,
        status: 'option_not_found',
        selector,
        expectedValue: desired,
        actualValue: el.value,
        message: `Option "${desired}" not found in dropdown "${spec.label}".`
      };
    }

    el.value = found.option.value;
    dispatchControlledEvents(el);
    const verified = verifyControlValue(el, desired);
    return {
      fieldKey: spec.fieldKey,
      label: spec.label,
      status: verified ? 'filled_verified' : 'verification_failed',
      selector,
      expectedValue: desired,
      actualValue: el.selectedOptions[0]?.textContent?.trim() ?? el.value,
      message: verified ? 'Selected and verified.' : 'Dropdown selection could not be verified.'
    };
  }

  // --- CUSTOM ARIA DROPDOWN ---
  if (el.getAttribute('role') === 'combobox' || el.getAttribute('aria-haspopup') === 'listbox') {
    const desired = String(rawVal);
    el.click();
    await new Promise((r) => setTimeout(r, 200));
    const options = Array.from(root.querySelectorAll('[role="option"]'));
    const exact = options.filter((o) => normalizeText(o.textContent ?? '') === normalizeText(desired));
    if (exact.length === 1) {
      (exact[0] as HTMLElement).click();
      dispatchControlledEvents(el);
      const verified = verifyControlValue(el, desired);
      return {
        fieldKey: spec.fieldKey,
        label: spec.label,
        status: verified ? 'filled_verified' : 'verification_failed',
        selector,
        expectedValue: desired,
        actualValue: el.textContent?.trim() ?? null,
        message: verified ? 'Custom dropdown selected and verified.' : 'Could not verify selection.'
      };
    }
    return {
      fieldKey: spec.fieldKey,
      label: spec.label,
      status: exact.length > 1 ? 'ambiguous_option' : 'option_not_found',
      selector,
      expectedValue: desired,
      actualValue: el.textContent?.trim() ?? null,
      message: `Custom dropdown match failed for "${desired}". Select manually.`
    };
  }

  // --- RADIO BUTTON GROUP ---
  if (el instanceof HTMLInputElement && el.type === 'radio') {
    const desired =
      typeof rawVal === 'boolean' ? (rawVal ? 'yes' : 'no') : normalizeText(String(rawVal));
    const group = el.name
      ? Array.from(root.querySelectorAll(`input[type="radio"][name="${el.name.replace(/"/g, '\\"')}"]`)) as HTMLInputElement[]
      : [el];

    if (!allowOverwrite && group.some((r) => r.checked)) {
      const checkedRadio = group.find((r) => r.checked)!;
      return {
        fieldKey: spec.fieldKey,
        label: spec.label,
        status: 'skipped_existing_value',
        selector,
        expectedValue: rawVal,
        actualValue: checkedRadio.value,
        message: 'Existing radio selection preserved.'
      };
    }

    const matching = group.filter((radio) => {
      const valNorm = normalizeText(radio.value);
      const labelEl = radio.id ? root.querySelector(`label[for="${radio.id}"]`) : radio.closest('label');
      const labelNorm = normalizeText(labelEl?.textContent ?? '');
      return valNorm === desired || labelNorm === desired;
    });

    if (matching.length !== 1) {
      return {
        fieldKey: spec.fieldKey,
        label: spec.label,
        status: matching.length > 1 ? 'ambiguous_option' : 'option_not_found',
        selector,
        expectedValue: rawVal,
        actualValue: null,
        message: `Could not uniquely match radio option "${String(rawVal)}".`
      };
    }

    matching[0]!.click();
    matching[0]!.checked = true;
    dispatchControlledEvents(matching[0]!);
    return {
      fieldKey: spec.fieldKey,
      label: spec.label,
      status: matching[0]!.checked ? 'filled_verified' : 'verification_failed',
      selector,
      expectedValue: rawVal,
      actualValue: matching[0]!.value,
      message: matching[0]!.checked ? 'Radio selected and verified.' : 'Radio check failed.'
    };
  }

  // --- CHECKBOX ---
  if (el instanceof HTMLInputElement && el.type === 'checkbox') {
    const desired = Boolean(rawVal);
    if (el.checked !== desired) {
      el.click();
      el.checked = desired;
      dispatchControlledEvents(el);
    }
    const verified = el.checked === desired;
    return {
      fieldKey: spec.fieldKey,
      label: spec.label,
      status: verified ? 'filled_verified' : 'verification_failed',
      selector,
      expectedValue: desired,
      actualValue: el.checked,
      message: verified ? 'Checkbox verified.' : 'Checkbox state mismatch.'
    };
  }

  // --- TEXT / DATE / TEXTAREA ---
  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    const desired = String(rawVal);
    if (!allowOverwrite && el.value.trim() !== '') {
      return {
        fieldKey: spec.fieldKey,
        label: spec.label,
        status: 'skipped_existing_value',
        selector,
        expectedValue: desired,
        actualValue: el.value,
        message: 'Existing value preserved (enable overwrite to replace).'
      };
    }

    setNativeValue(el, desired);
    const verified = verifyControlValue(el, desired);
    return {
      fieldKey: spec.fieldKey,
      label: spec.label,
      status: verified ? 'filled_verified' : 'verification_failed',
      selector,
      expectedValue: desired,
      actualValue: el.value,
      message: verified ? 'Filled and verified.' : 'Value did not persist after input event.'
    };
  }

  return {
    fieldKey: spec.fieldKey,
    label: spec.label,
    status: 'unmapped',
    selector,
    expectedValue: rawVal,
    actualValue: null,
    message: 'Unsupported control element.'
  };
}

/**
 * Applies verified data strictly for the active EMIS section.
 * Processes dependent dropdown chains strictly in parent -> child order.
 * NEVER clicks Save as Draft, Submit, or any submission button.
 */
export async function applySectionToDom(
  sectionId: SectionId,
  values: Record<string, string | boolean | null>,
  options: {
    manualOverrides?: Record<string, string>;
    allowOverwrite?: boolean;
    root?: Document | Element;
  } = {}
): Promise<SectionApplySummary> {
  const root = options.root ?? document;
  const manualOverrides = options.manualOverrides ?? {};
  const allowOverwrite = Boolean(options.allowOverwrite);

  const specs = getFieldSpecsForSection(sectionId);
  const chains = getDependentChainsForSection(sectionId);
  const chainKeys = new Set(chains.flatMap((c) => c.steps));
  const results: FieldApplyResult[] = [];

  // 1. Fill independent fields first
  let controls = detectVisibleControls(root);
  for (const spec of specs) {
    if (chainKeys.has(spec.fieldKey)) continue;
    const val = values[spec.fieldKey];
    if (val === null || val === undefined || val === '') {
      results.push({
        fieldKey: spec.fieldKey,
        label: spec.label,
        status: 'skipped_empty_value',
        selector: null,
        expectedValue: null,
        actualValue: null,
        message: 'No value supplied; skipped.'
      });
      continue;
    }
    const res = await fillSingleControl(spec, val, controls, manualOverrides, allowOverwrite, root);
    results.push(res);
  }

  // 2. Process dependent dropdown chains strictly in sequence
  for (const chain of chains) {
    for (const stepKey of chain.steps) {
      const spec = specs.find((s) => s.fieldKey === stepKey);
      if (!spec) continue;
      const val = values[stepKey];
      if (val === null || val === undefined || val === '') {
        results.push({
          fieldKey: spec.fieldKey,
          label: spec.label,
          status: 'skipped_empty_value',
          selector: null,
          expectedValue: null,
          actualValue: null,
          message: 'No value supplied; halted dependent chain step.'
        });
        break;
      }

      // Re-scan DOM so freshly rendered dependent selects are picked up
      controls = detectVisibleControls(root);
      const res = await fillSingleControl(spec, val, controls, manualOverrides, allowOverwrite, root);
      results.push(res);
      if (res.status !== 'filled_verified' && res.status !== 'skipped_existing_value') {
        break;
      }
    }
  }

  const filledCount = results.filter((r) => r.status === 'filled_verified').length;
  const skippedCount = results.filter(
    (r) => r.status === 'skipped_empty_value' || r.status === 'skipped_existing_value'
  ).length;
  const attentionCount = results.filter(
    (r) =>
      r.status !== 'filled_verified' &&
      r.status !== 'skipped_empty_value' &&
      r.status !== 'skipped_existing_value'
  ).length;

  return {
    sectionId,
    filledCount,
    attentionCount,
    skippedCount,
    verifiedAll: attentionCount === 0 && filledCount > 0,
    results
  };
}
