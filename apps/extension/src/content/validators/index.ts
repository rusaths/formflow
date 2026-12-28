export function verifyControlValue(element: HTMLElement, expected: string): boolean {
  const normExpected = expected.trim().toLowerCase();

  if (element instanceof HTMLSelectElement) {
    const selectedText = (element.selectedOptions[0]?.textContent ?? '').trim().toLowerCase();
    const selectedVal = element.value.trim().toLowerCase();
    return selectedText === normExpected || selectedVal === normExpected || selectedText.includes(normExpected);
  }

  if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement) {
    return element.value.trim().toLowerCase() === normExpected;
  }

  return (element.textContent ?? '').trim().toLowerCase().includes(normExpected);
}

export function verifyElementValue(
  element: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement,
  expected: string
): boolean {
  return verifyControlValue(element, expected);
}
