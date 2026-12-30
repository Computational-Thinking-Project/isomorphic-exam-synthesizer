import { partCapacity } from '../../services/questionTypes.js';

export const templateVersion = 'ext03-omr-a4-v2';
export const partsTemplateVersion = 'ext03-omr-a4-v3';
export const pdfGradingEnabled = import.meta.env?.VITE_PDF_GRADING_PILOT === 'true';

export function fitsPartsSheet(parts) {
  const counts = Object.keys(partCapacity).map((type) => [parts?.[type], partCapacity[type]]);
  return counts.every(([count, room]) => Number.isInteger(count) && count >= 0 && count <= room)
    && counts.some(([count]) => count > 0);
}

/** "Phần II, câu 3" for the 15th question of a 12/4/6 exam; "câu 15" without parts. */
export function gradingQuestionName(parts, questionNo) {
  let before = 0;
  if (parts) {
    for (const [index, type] of Object.keys(partCapacity).entries()) {
      if (questionNo <= before + parts[type]) return `Phần ${['I', 'II', 'III'][index]}, câu ${questionNo - before}`;
      before += parts[type];
    }
  }
  return `câu ${questionNo}`;
}
