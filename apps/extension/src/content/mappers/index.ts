export interface MappedFieldTarget {
  fieldKey: string;
  matchedControlId: string | null;
  status: 'mapped' | 'unmapped' | 'ambiguous';
}

export function createUnmappedTarget(fieldKey: string): MappedFieldTarget {
  return {
    fieldKey,
    matchedControlId: null,
    status: 'unmapped'
  };
}
