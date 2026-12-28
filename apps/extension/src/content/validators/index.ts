export function verifyElementValue(element: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, expected: string): boolean {
  return element.value.trim() === expected.trim();
}
