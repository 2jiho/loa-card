import type { CountPatternReading } from "./count-pattern";
import { parseCounterEvidence } from "./counter-evidence";
import { countStrongGap, countAgreementScore, countScoreAtCropSize, COUNT_FAINT_STROKES, COUNT_UNEXPLAINED_TRAILING_GLYPH } from "./count-pattern";
/** Independent digit recognition can corroborate an ambiguous pattern, but
 * cannot rescue absent icons, contradictory values or impossible levels. */
export function corroboratedCount(input: {
  pattern?: CountPatternReading; awakening: number | null; value: number | null;
  iconPresent?: boolean; ocrAgreed?: boolean; ocrConfirmedValue?: number;
}) {
  const { pattern: p, awakening: a, value: v } = input;
  // OCR agreeing with a partial pattern cannot erase visible unexplained ink
  // unless the single-digit candidate is strong and two readings agree. A
  // low-gap or weak candidate remains a second-digit veto.
  const strongTrailing = p?.reason === COUNT_UNEXPLAINED_TRAILING_GLYPH &&
    p.candidate === v && Number.isFinite(p.score) && p.score >= (p.strongScore ?? .45) &&
    Number.isFinite(p.gap) && p.gap >= countStrongGap(p) && input.ocrConfirmedValue === v;
  if (p?.reason === COUNT_UNEXPLAINED_TRAILING_GLYPH && !strongTrailing) return false;
  const valid = input.iconPresent === true && !!p &&
    a !== null && Number.isInteger(a) && a >= 0 && a < 5 &&
    v !== null && Number.isInteger(v) && v > 0 && v <= 15 - a * (a + 1) / 2 &&
    p.candidate === v && Number.isFinite(p.score) && Number.isFinite(p.gap);
  if (!valid || !p) return false;
  // Two validated numeric readings can resolve a close pattern ranking. Keep
  // the original pattern-only separation floor unless that proof is present.
  if (input.ocrConfirmedValue === v && (p.value === null || p.value === v) &&
      p.score >= countAgreementScore(.40, p) && p.gap >= 0) return true;
  return input.ocrAgreed === true && p.value === v && p.score >= countScoreAtCropSize(.30, p) && p.gap >= .018;
}

/** Whether the digit reader names the pattern's own value in all three crops it reads (whole strip,
 * digits only, white strokes only), each with its plus and at 70 or more.
 *
 * At 1920x1080 a runner-up can be too close in every frame alike (스콜라키아 +7: gap 0.030 of 0.035),
 * while no reading reaches the 90 that confirmCounter needs from two crops (89, 86, 84): a still list
 * draws the same pixels each time, so showing the row again changes nothing. The pattern must have
 * named the value itself, with all its vetoes passed. Only 2 to 9: a +15 cut at the right read 11
 * in all three. Any other number from the second text reader refuses. */
export function digitReaderAgreesUnanimously(pattern: CountPatternReading | undefined,
  readings: readonly { engine: string; text: string; confidence: number }[], maximum: number): boolean {
  const value = pattern?.value;
  if (typeof value !== 'number' || value < 2 || value > 9) return false;
  const crops = new Set<string>();
  for (const reading of readings) {
    const parsed = parseCounterEvidence(reading.text, maximum);
    if (reading.engine.startsWith('PP-OCRv6')) {
      if (parsed?.value !== value || !parsed.plus || !(reading.confidence >= 70)) return false;
      crops.add(reading.engine);
    } else if (parsed && parsed.value !== value) return false;
  }
  return crops.size === 3;
}

/** Whether the digit reader supports a pattern refused only because its strokes are faint (score 0.20
 * to the 0.22 floor of a resampled crop, runner-up 0.026 or more behind): two of its three crops say
 * the pattern's first candidate, with the plus, at 80 or more, and no reading, however weak, is
 * another possible count. Only 2 to 9, as above.
 *
 * Measured case: 헨리 +5 at 1920x1080 scores 0.216 to 0.217 in every share; the reader's best crop came
 * out at 91 or 92 from recordings and at 89 in two live shares, where confirmCounter needs 90. On
 * 29,743 drawn numbers (clean, partly covered, cut at the right) this rule accepted 9, none wrong.
 * Like any count the reader confirms, it needs a still list, or two fresh readings of different frames
 * at least 0.25 s apart that agree (field-acceptance.ts). */
export function digitReaderAgreesOnFaintPattern(pattern: CountPatternReading | undefined,
  readings: readonly { engine: string; text: string; confidence: number }[], maximum: number): boolean {
  const value = pattern?.candidate;
  if (!pattern || typeof value !== 'number' || value < 2 || value > 9 || pattern.value !== null ||
    pattern.reason !== COUNT_FAINT_STROKES || pattern.contrastFloor === undefined ||
    !(pattern.score >= .20) || !(pattern.gap >= .026)) return false;
  const sure = new Set<string>();
  for (const reading of readings) {
    const parsed = parseCounterEvidence(reading.text, maximum);
    if (parsed && parsed.value !== value) return false;
    if (parsed?.plus && reading.engine.startsWith('PP-OCRv6') && reading.confidence >= 80) sure.add(reading.engine);
  }
  return sure.size >= 2;
}
