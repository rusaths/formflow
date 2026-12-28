# OCR Processing Pipeline

FormFlow recognises **English handwritten entries only** (Sinhala printed labels on the admission form are ignored).

Pipeline stages:
1. Image preprocessing (contrast enhancement, rotation, deskew)
2. Document detection and perspective correction
3. Handwriting-capable OCR recognition (via replaceable `OcrProviderAdapter`)
4. Text extraction with bounding boxes and token confidence
5. Field identification
6. Data normalisation (dates, phone numbers, NICs)
7. Schema validation
8. Structured JSON output preserving `ocrRawValue`, `extractedValue`, and `userCorrectedValue` separately
