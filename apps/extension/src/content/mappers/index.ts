import type { SectionId } from '@formflow/shared-types';
import { getFieldSpecsForSection, type FieldMappingSpec } from '@formflow/field-mapping';
import type { FieldDiagnostic } from '../../messaging';
import type { DetectedFormControl } from '../detectors';

export interface MappedFieldMatch {
  spec: FieldMappingSpec;
  status: 'mapped' | 'unmapped' | 'ambiguous';
  control: DetectedFormControl | null;
  candidates: DetectedFormControl[];
  overriddenByUser: boolean;
}

function normalizeToken(value: string): string {
  return value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function scoreControlMatch(spec: FieldMappingSpec, control: DetectedFormControl): number {
  const haystacks = [
    normalizeToken(control.label),
    normalizeToken(control.name),
    normalizeToken(control.id)
  ].filter(Boolean);

  let best = 0;
  for (const hint of spec.labelHints) {
    const h = normalizeToken(hint);
    for (const hay of haystacks) {
      if (hay === h) {
        best = Math.max(best, 100);
      } else if (hay.includes(h) && h.length >= 4) {
        best = Math.max(best, 75);
      }
    }
  }

  // Bonus when control type matches spec
  if (best > 0) {
    if (
      (spec.controlType === 'select' && (control.type === 'select' || control.type === 'custom_dropdown')) ||
      (spec.controlType === 'radio' && control.type === 'radio') ||
      (spec.controlType === 'checkbox' && control.type === 'checkbox') ||
      (spec.controlType === 'date' && (control.type === 'date' || control.type === 'text')) ||
      (spec.controlType === 'textarea' && control.type === 'textarea') ||
      (spec.controlType === 'text' && (control.type === 'text' || control.type === 'email' || control.type === 'tel'))
    ) {
      best += 10;
    }
  }

  return best;
}

export function resolveFieldMatch(
  spec: FieldMappingSpec,
  controls: DetectedFormControl[],
  manualOverrides: Record<string, string> = {},
  root: Document | Element = document
): MappedFieldMatch {
  const overrideSelector = manualOverrides[spec.fieldKey];
  if (overrideSelector && overrideSelector.trim()) {
    const found = root.querySelector(overrideSelector.trim()) as HTMLElement | null;
    if (found) {
      const existing = controls.find((c) => c.element === found);
      return {
        spec,
        status: 'mapped',
        control: existing ?? {
          element: found,
          selector: overrideSelector.trim(),
          tagName: found.tagName.toLowerCase(),
          type: found instanceof HTMLInputElement ? found.type : found.tagName.toLowerCase(),
          name: found.getAttribute('name') ?? '',
          id: found.id ?? '',
          label: overrideSelector.trim()
        },
        candidates: existing ? [existing] : [],
        overriddenByUser: true
      };
    }
  }

  const scored = controls
    .map((control) => ({ control, score: scoreControlMatch(spec, control) }))
    .filter((entry) => entry.score >= 75)
    .sort((a, b) => b.score - a.score);

  if (scored.length === 0) {
    return {
      spec,
      status: 'unmapped',
      control: null,
      candidates: [],
      overriddenByUser: false
    };
  }

  const topScore = scored[0]!.score;
  const tiedTop = scored.filter((s) => s.score === topScore);

  // For radio groups, multiple radio inputs sharing the same name are one logical field
  const distinctTargets = new Set(
    tiedTop.map((t) => (t.control.type === 'radio' && t.control.name ? `radio:${t.control.name}` : t.control.selector))
  );

  if (distinctTargets.size > 1) {
    return {
      spec,
      status: 'ambiguous',
      control: null,
      candidates: tiedTop.map((t) => t.control),
      overriddenByUser: false
    };
  }

  return {
    spec,
    status: 'mapped',
    control: scored[0]!.control,
    candidates: scored.map((s) => s.control),
    overriddenByUser: false
  };
}

export function diagnoseSectionMappings(
  sectionId: SectionId,
  controls: DetectedFormControl[],
  manualOverrides: Record<string, string> = {},
  root: Document | Element = document
): FieldDiagnostic[] {
  const specs = getFieldSpecsForSection(sectionId);
  return specs.map((spec) => {
    const match = resolveFieldMatch(spec, controls, manualOverrides, root);
    return {
      fieldKey: spec.fieldKey,
      label: spec.label,
      status: match.status,
      matchedSelector: match.control?.selector ?? null,
      matchedLabel: match.control?.label ?? null,
      candidates: match.candidates.map((c) => c.selector),
      overriddenByUser: match.overriddenByUser
    };
  });
}
