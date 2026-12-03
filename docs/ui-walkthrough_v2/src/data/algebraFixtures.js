export const LIBRARY_EXAMS = [
  {
    id: 'exam-algebra-review',
    title: 'Ôn tập Đại số',
    status: 'draft',
    statusLabel: 'Đang chuẩn bị',
    date: '16/10/2026',
    actionLabel: 'Tiếp tục',
    questionCount: 5,
    sourceFileName: 'De_on_tap_Dai_so.docx',
    sourceFileSize: '42 KB',
  },
  {
    id: 'exam-equations',
    title: 'Luyện tập phương trình và hệ phương trình',
    status: 'approved',
    statusLabel: 'Đã chốt',
    date: '15/10/2026',
    actionLabel: 'Mở bản chốt',
    questionCount: 5,
    sourceFileName: 'Luyen_tap_phuong_trinh.docx',
    sourceFileSize: '38 KB',
  },
  {
    id: 'exam-inequalities',
    title: 'Ôn tập biểu thức và bất phương trình',
    status: 'exported',
    statusLabel: 'Đã xuất',
    date: '14/10/2026',
    actionLabel: 'Mở bản chốt',
    questionCount: 5,
    sourceFileName: 'Bieu_thuc_bat_phuong_trinh.tex',
    sourceFileSize: '31 KB',
  },
];

export const ALGEBRA_QUESTIONS = [
  {
    id: 'Q1',
    number: 1,
    prompt: 'Với x ≠ 3, rút gọn biểu thức phân thức  P = (x² − 9) / (x − 3).',
    layout: '2col',
    options: [
      { id: 'A', text: 'x + 3', isKey: true },
      { id: 'B', text: 'x − 3', isKey: false },
      { id: 'C', text: 'x² − 3', isKey: false },
      { id: 'D', text: '1', isKey: false },
    ],
    solution:
      'Phân tích x² − 9 = (x − 3)(x + 3); với điều kiện x ≠ 3, rút gọn được P = x + 3.',
  },
  {
    id: 'Q2',
    number: 2,
    prompt: 'Giải phương trình bậc nhất  3x − 5 = 10.',
    layout: '4col',
    options: [
      { id: 'A', text: 'x = 3', isKey: false },
      { id: 'B', text: 'x = 4', isKey: false },
      { id: 'C', text: 'x = 5', isKey: true },
      { id: 'D', text: 'x = 6', isKey: false },
    ],
    solution:
      'Chuyển vế được 3x = 15, chia hai vế cho 3 thu được nghiệm duy nhất x = 5.',
  },
  {
    id: 'Q3',
    number: 3,
    prompt: 'Tập nghiệm S của phương trình bậc hai  x² − 5x + 6 = 0  là:',
    layout: '2col',
    options: [
      { id: 'A', text: '{−2; −3}', isKey: false },
      { id: 'B', text: '{1; 6}', isKey: false },
      { id: 'C', text: '{2; 3}', isKey: true },
      { id: 'D', text: '∅', isKey: false },
    ],
    solution:
      'Phương trình tương đương (x − 2)(x − 3) = 0, suy ra tập nghiệm S = {2; 3}.',
  },
  {
    id: 'Q4',
    number: 4,
    prompt: 'Tìm nghiệm (x; y) của hệ phương trình bậc nhất hai ẩn  x + y = 7  và  2x − y = 5.',
    layout: '4col',
    options: [
      { id: 'A', text: '(3; 4)', isKey: false },
      { id: 'B', text: '(4; 3)', isKey: true },
      { id: 'C', text: '(5; 2)', isKey: false },
      { id: 'D', text: '(2; 5)', isKey: false },
    ],
    solution:
      'Cộng hai phương trình theo từng vế được 3x = 12, suy ra x = 4 và thay vào được y = 3.',
  },
  {
    id: 'Q5',
    number: 5,
    prompt: 'Tìm tập nghiệm của bất phương trình bậc nhất  2x − 7 > 1.',
    layout: '4col',
    options: [
      { id: 'A', text: 'x < 4', isKey: false },
      { id: 'B', text: 'x ≥ 4', isKey: false },
      { id: 'C', text: 'x > 3', isKey: false },
      { id: 'D', text: 'x > 4', isKey: true },
    ],
    solution:
      'Chuyển vế thu được 2x > 8, chia hai vế cho số dương 2 được nghiệm x > 4.',
  },
];

export const SAMPLE_DIRECT_TEXT = `Câu 1. Với x ≠ 3, rút gọn biểu thức phân thức P = (x² − 9) / (x − 3).
A. x + 3  *
B. x − 3
C. x² − 3
D. 1

Câu 2. Giải phương trình bậc nhất 3x − 5 = 10.
A. x = 3 | B. x = 4 | C. x = 5 * | D. x = 6

Câu 3. Tập nghiệm S của phương trình bậc hai x² − 5x + 6 = 0 là:
A. {−2; −3} | B. {1; 6} | C. {2; 3} * | D. ∅`;

export function createInitialProgressVersions(numVersions, scenario = 'streaming') {
  const codes = Array.from({ length: numVersions }, (_, i) => `Mã ${101 + i}`);

  if (scenario === 'starter') {
    return codes.map((code, idx) => ({
      code,
      done: 0,
      total: 5,
      state: idx === 0 ? 'active' : 'pending',
      missingQuestions: [],
    }));
  }

  if (scenario === 'complete') {
    return codes.map((code) => ({
      code,
      done: 5,
      total: 5,
      state: 'complete',
      missingQuestions: [],
    }));
  }

  if (scenario === 'partial') {
    return codes.map((code, idx) => {
      if (idx === 1 || (numVersions === 1 && idx === 0)) {
        return {
          code,
          done: 3,
          total: 5,
          state: 'partial',
          missingQuestions: ['Câu 4', 'Câu 5'],
        };
      }
      return {
        code,
        done: 5,
        total: 5,
        state: 'complete',
        missingQuestions: [],
      };
    });
  }

  // streaming default: reflects 6/10 for N=2 or 12/20 for N=4 matching Figma S05 states
  if (numVersions <= 2) {
    return codes.map((code, idx) => {
      if (idx === 0) return { code, done: 5, total: 5, state: 'complete', missingQuestions: [] };
      return { code, done: 1, total: 5, state: 'active', missingQuestions: [] };
    });
  }

  return codes.map((code, idx) => {
    if (idx < 2) return { code, done: 5, total: 5, state: 'complete', missingQuestions: [] };
    if (idx === 2) return { code, done: 2, total: 5, state: 'active', missingQuestions: [] };
    return { code, done: 0, total: 5, state: 'pending', missingQuestions: [] };
  });
}
