export const SOURCE_REVIEW_QUESTIONS = [
  {
    id: 'Q1',
    number: 1,
    lead: 'Với x ≠ 3, rút gọn biểu thức:',
    formula: 'P = (x² − 9) / (x − 3)',
    options: [
      { id: 'A', text: 'x + 3', isKey: true },
      { id: 'B', text: 'x − 3', isKey: false },
      { id: 'C', text: 'x² − 3', isKey: false },
      { id: 'D', text: '1', isKey: false },
    ],
    solutionLines: [
      'x² − 9 = (x − 3)(x + 3).',
      'Vì x ≠ 3 nên P = x + 3. Chọn A.',
    ],
  },
  {
    id: 'Q2',
    number: 2,
    lead: 'Giải phương trình bậc nhất một ẩn:',
    formula: '3x − 5 = 10',
    options: [
      { id: 'A', text: 'x = 3', isKey: false },
      { id: 'B', text: 'x = 4', isKey: false },
      { id: 'C', text: 'x = 5', isKey: true },
      { id: 'D', text: 'x = 6', isKey: false },
    ],
    solutionLines: [
      'Chuyển vế thu được 3x = 15.',
      'Chia hai vế cho 3 được x = 5. Chọn C.',
    ],
  },
  {
    id: 'Q3',
    number: 3,
    lead: 'Tìm tập nghiệm S của phương trình bậc hai:',
    formula: 'x² − 5x + 6 = 0',
    options: [
      { id: 'A', text: '{−2; −3}', isKey: false },
      { id: 'B', text: '{1; 6}', isKey: false },
      { id: 'C', text: '{2; 3}', isKey: true },
      { id: 'D', text: '∅', isKey: false },
    ],
    solutionLines: [
      'Phân tích đa thức thành nhân tử: (x − 2)(x − 3) = 0.',
      'Suy ra x = 2 hoặc x = 3, nên S = {2; 3}. Chọn C.',
    ],
  },
  {
    id: 'Q4',
    number: 4,
    lead: 'Tìm nghiệm (x; y) của hệ phương trình bậc nhất hai ẩn:',
    formula: 'x + y = 7  và  2x − y = 5',
    options: [
      { id: 'A', text: '(3; 4)', isKey: false },
      { id: 'B', text: '(4; 3)', isKey: true },
      { id: 'C', text: '(5; 2)', isKey: false },
      { id: 'D', text: '(2; 5)', isKey: false },
    ],
    solutionLines: [
      'Cộng từng vế hai phương trình được 3x = 12, suy ra x = 4.',
      'Thay vào x + y = 7 thu được y = 3. Vậy (x; y) = (4; 3). Chọn B.',
    ],
  },
  {
    id: 'Q5',
    number: 5,
    lead: 'Tìm tập nghiệm của bất phương trình bậc nhất:',
    formula: '2x − 7 > 1',
    options: [
      { id: 'A', text: 'x < 4', isKey: false },
      { id: 'B', text: 'x ≥ 4', isKey: false },
      { id: 'C', text: 'x > 3', isKey: false },
      { id: 'D', text: 'x > 4', isKey: true },
    ],
    solutionLines: [
      'Chuyển vế thu được 2x > 8.',
      'Chia hai vế cho 2 > 0 được x > 4. Chọn D.',
    ],
  },
];

export const VARIANT_REVIEW_MATRIX = {
  1: {
    1: {
      primary: {
        lead: 'Với x ≠ 4, rút gọn biểu thức:',
        formula: 'Q = (x² − 16) / (x − 4)',
        options: [
          { id: 'A', text: 'x − 4', isKey: false },
          { id: 'B', text: 'x + 4', isKey: true },
          { id: 'C', text: 'x² − 4', isKey: false },
          { id: 'D', text: '1', isKey: false },
        ],
        solutionLines: [
          'x² − 16 = (x − 4)(x + 4).',
          'Vì x ≠ 4 nên Q = x + 4. Chọn B.',
        ],
      },
      alt: {
        lead: 'Với x ≠ 7, rút gọn biểu thức:',
        formula: 'Q = (x² − 49) / (x − 7)',
        options: [
          { id: 'A', text: 'x − 7', isKey: false },
          { id: 'B', text: 'x + 7', isKey: true },
          { id: 'C', text: 'x² − 7', isKey: false },
          { id: 'D', text: '1', isKey: false },
        ],
        solutionLines: [
          'x² − 49 = (x − 7)(x + 7).',
          'Vì x ≠ 7 nên Q = x + 7. Chọn B.',
        ],
      },
    },
    2: {
      primary: {
        lead: 'Với x ≠ 5, rút gọn biểu thức:',
        formula: 'Q = (x² − 25) / (x − 5)',
        options: [
          { id: 'A', text: 'x − 5', isKey: false },
          { id: 'B', text: 'x + 25', isKey: false },
          { id: 'C', text: 'x + 5', isKey: true },
          { id: 'D', text: '5', isKey: false },
        ],
        solutionLines: [
          'x² − 25 = (x − 5)(x + 5).',
          'Vì x ≠ 5 nên Q = x + 5. Chọn C.',
        ],
      },
      alt: {
        lead: 'Với x ≠ 8, rút gọn biểu thức:',
        formula: 'Q = (x² − 64) / (x − 8)',
        options: [
          { id: 'A', text: 'x + 8', isKey: true },
          { id: 'B', text: 'x − 8', isKey: false },
          { id: 'C', text: 'x² − 8', isKey: false },
          { id: 'D', text: '8', isKey: false },
        ],
        solutionLines: [
          'x² − 64 = (x − 8)(x + 8).',
          'Vì x ≠ 8 nên Q = x + 8. Chọn A.',
        ],
      },
    },
    3: {
      primary: {
        lead: 'Với x ≠ 6, rút gọn biểu thức:',
        formula: 'Q = (x² − 36) / (x − 6)',
        options: [
          { id: 'A', text: 'x − 6', isKey: false },
          { id: 'B', text: 'x + 6', isKey: true },
          { id: 'C', text: 'x² − 6', isKey: false },
          { id: 'D', text: '6', isKey: false },
        ],
        solutionLines: [
          'x² − 36 = (x − 6)(x + 6).',
          'Vì x ≠ 6 nên Q = x + 6. Chọn B.',
        ],
      },
      alt: {
        lead: 'Với x ≠ 9, rút gọn biểu thức:',
        formula: 'Q = (x² − 81) / (x − 9)',
        options: [
          { id: 'A', text: 'x − 9', isKey: false },
          { id: 'B', text: 'x² − 9', isKey: false },
          { id: 'C', text: 'x + 9', isKey: true },
          { id: 'D', text: '9', isKey: false },
        ],
        solutionLines: [
          'x² − 81 = (x − 9)(x + 9).',
          'Vì x ≠ 9 nên Q = x + 9. Chọn C.',
        ],
      },
    },
    4: {
      primary: {
        lead: 'Với x ≠ 2, rút gọn biểu thức:',
        formula: 'Q = (x² − 4) / (x − 2)',
        options: [
          { id: 'A', text: 'x + 2', isKey: true },
          { id: 'B', text: 'x − 2', isKey: false },
          { id: 'C', text: 'x² − 2', isKey: false },
          { id: 'D', text: '2', isKey: false },
        ],
        solutionLines: [
          'x² − 4 = (x − 2)(x + 2).',
          'Vì x ≠ 2 nên Q = x + 2. Chọn A.',
        ],
      },
      alt: {
        lead: 'Với x ≠ 10, rút gọn biểu thức:',
        formula: 'Q = (x² − 100) / (x − 10)',
        options: [
          { id: 'A', text: 'x − 10', isKey: false },
          { id: 'B', text: 'x + 10', isKey: true },
          { id: 'C', text: 'x² − 10', isKey: false },
          { id: 'D', text: '10', isKey: false },
        ],
        solutionLines: [
          'x² − 100 = (x − 10)(x + 10).',
          'Vì x ≠ 10 nên Q = x + 10. Chọn B.',
        ],
      },
    },
  },
  2: {
    1: {
      primary: {
        lead: 'Giải phương trình bậc nhất một ẩn:',
        formula: '4x − 7 = 17',
        options: [
          { id: 'A', text: 'x = 5', isKey: false },
          { id: 'B', text: 'x = 6', isKey: true },
          { id: 'C', text: 'x = 7', isKey: false },
          { id: 'D', text: 'x = 8', isKey: false },
        ],
        solutionLines: [
          'Chuyển −7 sang vế phải được 4x = 24.',
          'Chia hai vế cho 4 thu được x = 6. Chọn B.',
        ],
      },
      alt: {
        lead: 'Giải phương trình bậc nhất một ẩn:',
        formula: '4x − 9 = 19',
        options: [
          { id: 'A', text: 'x = 6', isKey: false },
          { id: 'B', text: 'x = 7', isKey: true },
          { id: 'C', text: 'x = 8', isKey: false },
          { id: 'D', text: 'x = 9', isKey: false },
        ],
        solutionLines: [
          'Chuyển −9 sang vế phải được 4x = 28.',
          'Chia hai vế cho 4 thu được x = 7. Chọn B.',
        ],
      },
    },
    2: {
      primary: {
        lead: 'Giải phương trình bậc nhất một ẩn:',
        formula: '5x − 8 = 12',
        options: [
          { id: 'A', text: 'x = 4', isKey: true },
          { id: 'B', text: 'x = 5', isKey: false },
          { id: 'C', text: 'x = 3', isKey: false },
          { id: 'D', text: 'x = 6', isKey: false },
        ],
        solutionLines: [
          'Chuyển −8 sang vế phải được 5x = 20.',
          'Chia hai vế cho 5 thu được x = 4. Chọn A.',
        ],
      },
      alt: {
        lead: 'Giải phương trình bậc nhất một ẩn:',
        formula: '5x − 3 = 22',
        options: [
          { id: 'A', text: 'x = 4', isKey: false },
          { id: 'B', text: 'x = 5', isKey: true },
          { id: 'C', text: 'x = 6', isKey: false },
          { id: 'D', text: 'x = 3', isKey: false },
        ],
        solutionLines: [
          'Chuyển −3 sang vế phải được 5x = 25.',
          'Chia hai vế cho 5 thu được x = 5. Chọn B.',
        ],
      },
    },
    3: {
      primary: {
        lead: 'Giải phương trình bậc nhất một ẩn:',
        formula: '2x + 9 = 23',
        options: [
          { id: 'A', text: 'x = 6', isKey: false },
          { id: 'B', text: 'x = 8', isKey: false },
          { id: 'C', text: 'x = 7', isKey: true },
          { id: 'D', text: 'x = 9', isKey: false },
        ],
        solutionLines: [
          'Chuyển 9 sang vế phải được 2x = 14.',
          'Chia hai vế cho 2 thu được x = 7. Chọn C.',
        ],
      },
      alt: {
        lead: 'Giải phương trình bậc nhất một ẩn:',
        formula: '2x + 5 = 21',
        options: [
          { id: 'A', text: 'x = 7', isKey: false },
          { id: 'B', text: 'x = 9', isKey: false },
          { id: 'C', text: 'x = 6', isKey: false },
          { id: 'D', text: 'x = 8', isKey: true },
        ],
        solutionLines: [
          'Chuyển 5 sang vế phải được 2x = 16.',
          'Chia hai vế cho 2 thu được x = 8. Chọn D.',
        ],
      },
    },
    4: {
      primary: {
        lead: 'Giải phương trình bậc nhất một ẩn:',
        formula: '6x − 11 = 19',
        options: [
          { id: 'A', text: 'x = 4', isKey: false },
          { id: 'B', text: 'x = 6', isKey: false },
          { id: 'C', text: 'x = 5', isKey: true },
          { id: 'D', text: 'x = 3', isKey: false },
        ],
        solutionLines: [
          'Chuyển −11 sang vế phải được 6x = 30.',
          'Chia hai vế cho 6 thu được x = 5. Chọn C.',
        ],
      },
      alt: {
        lead: 'Giải phương trình bậc nhất một ẩn:',
        formula: '6x − 7 = 29',
        options: [
          { id: 'A', text: 'x = 6', isKey: true },
          { id: 'B', text: 'x = 5', isKey: false },
          { id: 'C', text: 'x = 7', isKey: false },
          { id: 'D', text: 'x = 4', isKey: false },
        ],
        solutionLines: [
          'Chuyển −7 sang vế phải được 6x = 36.',
          'Chia hai vế cho 6 thu được x = 6. Chọn A.',
        ],
      },
    },
  },
  3: {
    1: {
      primary: {
        lead: 'Tìm tập nghiệm S của phương trình bậc hai:',
        formula: 'x² − 7x + 12 = 0',
        options: [
          { id: 'A', text: '{3; 4}', isKey: true },
          { id: 'B', text: '{−3; −4}', isKey: false },
          { id: 'C', text: '{2; 6}', isKey: false },
          { id: 'D', text: '{1; 12}', isKey: false },
        ],
        solutionLines: [
          'Phương trình tương đương (x − 3)(x − 4) = 0.',
          'Tập nghiệm là S = {3; 4}. Chọn A.',
        ],
      },
      alt: {
        lead: 'Tìm tập nghiệm S của phương trình bậc hai:',
        formula: 'x² − 9x + 20 = 0',
        options: [
          { id: 'A', text: '{2; 10}', isKey: false },
          { id: 'B', text: '{4; 5}', isKey: true },
          { id: 'C', text: '{−4; −5}', isKey: false },
          { id: 'D', text: '{1; 20}', isKey: false },
        ],
        solutionLines: [
          'Phương trình tương đương (x − 4)(x − 5) = 0.',
          'Tập nghiệm là S = {4; 5}. Chọn B.',
        ],
      },
    },
    2: {
      primary: {
        lead: 'Tìm tập nghiệm S của phương trình bậc hai:',
        formula: 'x² − 6x + 8 = 0',
        options: [
          { id: 'A', text: '{1; 8}', isKey: false },
          { id: 'B', text: '{−2; −4}', isKey: false },
          { id: 'C', text: '{2; 4}', isKey: true },
          { id: 'D', text: '∅', isKey: false },
        ],
        solutionLines: [
          'Phương trình tương đương (x − 2)(x − 4) = 0.',
          'Tập nghiệm là S = {2; 4}. Chọn C.',
        ],
      },
      alt: {
        lead: 'Tìm tập nghiệm S của phương trình bậc hai:',
        formula: 'x² − 8x + 15 = 0',
        options: [
          { id: 'A', text: '{3; 5}', isKey: true },
          { id: 'B', text: '{−3; −5}', isKey: false },
          { id: 'C', text: '{1; 15}', isKey: false },
          { id: 'D', text: '∅', isKey: false },
        ],
        solutionLines: [
          'Phương trình tương đương (x − 3)(x − 5) = 0.',
          'Tập nghiệm là S = {3; 5}. Chọn A.',
        ],
      },
    },
    3: {
      primary: {
        lead: 'Tìm tập nghiệm S của phương trình bậc hai:',
        formula: 'x² − 8x + 12 = 0',
        options: [
          { id: 'A', text: '{3; 4}', isKey: false },
          { id: 'B', text: '{2; 6}', isKey: true },
          { id: 'C', text: '{−2; −6}', isKey: false },
          { id: 'D', text: '{1; 12}', isKey: false },
        ],
        solutionLines: [
          'Phương trình tương đương (x − 2)(x − 6) = 0.',
          'Tập nghiệm là S = {2; 6}. Chọn B.',
        ],
      },
      alt: {
        lead: 'Tìm tập nghiệm S của phương trình bậc hai:',
        formula: 'x² − 10x + 21 = 0',
        options: [
          { id: 'A', text: '{1; 21}', isKey: false },
          { id: 'B', text: '{−3; −7}', isKey: false },
          { id: 'C', text: '{3; 7}', isKey: true },
          { id: 'D', text: '∅', isKey: false },
        ],
        solutionLines: [
          'Phương trình tương đương (x − 3)(x − 7) = 0.',
          'Tập nghiệm là S = {3; 7}. Chọn C.',
        ],
      },
    },
    4: {
      primary: {
        lead: 'Tìm tập nghiệm S của phương trình bậc hai:',
        formula: 'x² − 9x + 14 = 0',
        options: [
          { id: 'A', text: '{1; 14}', isKey: false },
          { id: 'B', text: '{−2; −7}', isKey: false },
          { id: 'C', text: '∅', isKey: false },
          { id: 'D', text: '{2; 7}', isKey: true },
        ],
        solutionLines: [
          'Phương trình tương đương (x − 2)(x − 7) = 0.',
          'Tập nghiệm là S = {2; 7}. Chọn D.',
        ],
      },
      alt: {
        lead: 'Tìm tập nghiệm S của phương trình bậc hai:',
        formula: 'x² − 11x + 24 = 0',
        options: [
          { id: 'A', text: '{3; 8}', isKey: true },
          { id: 'B', text: '{4; 6}', isKey: false },
          { id: 'C', text: '{−3; −8}', isKey: false },
          { id: 'D', text: '{1; 24}', isKey: false },
        ],
        solutionLines: [
          'Phương trình tương đương (x − 3)(x − 8) = 0.',
          'Tập nghiệm là S = {3; 8}. Chọn A.',
        ],
      },
    },
  },
  4: {
    1: {
      primary: {
        lead: 'Tìm nghiệm (x; y) của hệ phương trình bậc nhất hai ẩn:',
        formula: 'x + y = 9  và  2x − y = 6',
        options: [
          { id: 'A', text: '(4; 5)', isKey: false },
          { id: 'B', text: '(5; 4)', isKey: true },
          { id: 'C', text: '(6; 3)', isKey: false },
          { id: 'D', text: '(3; 6)', isKey: false },
        ],
        solutionLines: [
          'Cộng hai phương trình theo vế được 3x = 15, suy ra x = 5.',
          'Thay vào x + y = 9 được y = 4. Vậy (x; y) = (5; 4). Chọn B.',
        ],
      },
      alt: {
        lead: 'Tìm nghiệm (x; y) của hệ phương trình bậc nhất hai ẩn:',
        formula: 'x + y = 11  và  2x − y = 7',
        options: [
          { id: 'A', text: '(6; 5)', isKey: true },
          { id: 'B', text: '(5; 6)', isKey: false },
          { id: 'C', text: '(7; 4)', isKey: false },
          { id: 'D', text: '(4; 7)', isKey: false },
        ],
        solutionLines: [
          'Cộng hai phương trình theo vế được 3x = 18, suy ra x = 6.',
          'Thay vào x + y = 11 được y = 5. Vậy (x; y) = (6; 5). Chọn A.',
        ],
      },
    },
    2: {
      primary: {
        lead: 'Tìm nghiệm (x; y) của hệ phương trình bậc nhất hai ẩn:',
        formula: 'x + y = 8  và  3x − y = 4',
        options: [
          { id: 'A', text: '(5; 3)', isKey: false },
          { id: 'B', text: '(4; 4)', isKey: false },
          { id: 'C', text: '(3; 5)', isKey: true },
          { id: 'D', text: '(2; 6)', isKey: false },
        ],
        solutionLines: [
          'Cộng hai phương trình theo vế được 4x = 12, suy ra x = 3.',
          'Thay vào x + y = 8 được y = 5. Vậy (x; y) = (3; 5). Chọn C.',
        ],
      },
      alt: {
        lead: 'Tìm nghiệm (x; y) của hệ phương trình bậc nhất hai ẩn:',
        formula: 'x + y = 10  và  3x − y = 6',
        options: [
          { id: 'A', text: '(6; 4)', isKey: false },
          { id: 'B', text: '(4; 6)', isKey: true },
          { id: 'C', text: '(5; 5)', isKey: false },
          { id: 'D', text: '(3; 7)', isKey: false },
        ],
        solutionLines: [
          'Cộng hai phương trình theo vế được 4x = 16, suy ra x = 4.',
          'Thay vào x + y = 10 được y = 6. Vậy (x; y) = (4; 6). Chọn B.',
        ],
      },
    },
    3: {
      primary: {
        lead: 'Tìm nghiệm (x; y) của hệ phương trình bậc nhất hai ẩn:',
        formula: 'x + 2y = 10  và  x − y = 1',
        options: [
          { id: 'A', text: '(4; 3)', isKey: true },
          { id: 'B', text: '(3; 4)', isKey: false },
          { id: 'C', text: '(5; 2)', isKey: false },
          { id: 'D', text: '(2; 4)', isKey: false },
        ],
        solutionLines: [
          'Trừ hai phương trình theo vế được 3y = 9, suy ra y = 3.',
          'Thay vào x − y = 1 được x = 4. Vậy (x; y) = (4; 3). Chọn A.',
        ],
      },
      alt: {
        lead: 'Tìm nghiệm (x; y) của hệ phương trình bậc nhất hai ẩn:',
        formula: 'x + 2y = 13  và  x − y = 4',
        options: [
          { id: 'A', text: '(3; 5)', isKey: false },
          { id: 'B', text: '(6; 2)', isKey: false },
          { id: 'C', text: '(8; 4)', isKey: false },
          { id: 'D', text: '(7; 3)', isKey: true },
        ],
        solutionLines: [
          'Trừ hai phương trình theo vế được 3y = 9, suy ra y = 3.',
          'Thay vào x − y = 4 được x = 7. Vậy (x; y) = (7; 3). Chọn D.',
        ],
      },
    },
    4: {
      primary: {
        lead: 'Tìm nghiệm (x; y) của hệ phương trình bậc nhất hai ẩn:',
        formula: '2x + y = 11  và  x − y = 1',
        options: [
          { id: 'A', text: '(3; 5)', isKey: false },
          { id: 'B', text: '(4; 3)', isKey: true },
          { id: 'C', text: '(5; 1)', isKey: false },
          { id: 'D', text: '(2; 7)', isKey: false },
        ],
        solutionLines: [
          'Cộng hai phương trình theo vế được 3x = 12, suy ra x = 4.',
          'Thay vào x − y = 1 được y = 3. Vậy (x; y) = (4; 3). Chọn B.',
        ],
      },
      alt: {
        lead: 'Tìm nghiệm (x; y) của hệ phương trình bậc nhất hai ẩn:',
        formula: '2x + y = 14  và  x − y = 4',
        options: [
          { id: 'A', text: '(5; 4)', isKey: false },
          { id: 'B', text: '(4; 6)', isKey: false },
          { id: 'C', text: '(6; 2)', isKey: true },
          { id: 'D', text: '(7; 0)', isKey: false },
        ],
        solutionLines: [
          'Cộng hai phương trình theo vế được 3x = 18, suy ra x = 6.',
          'Thay vào x − y = 4 được y = 2. Vậy (x; y) = (6; 2). Chọn C.',
        ],
      },
    },
  },
  5: {
    1: {
      primary: {
        lead: 'Tìm tập nghiệm của bất phương trình bậc nhất:',
        formula: '3x − 8 > 7',
        options: [
          { id: 'A', text: 'x < 5', isKey: false },
          { id: 'B', text: 'x ≥ 5', isKey: false },
          { id: 'C', text: 'x > 5', isKey: true },
          { id: 'D', text: 'x > 3', isKey: false },
        ],
        solutionLines: [
          'Chuyển −8 sang vế phải được 3x > 15.',
          'Chia hai vế cho 3 > 0 thu được x > 5. Chọn C.',
        ],
      },
      alt: {
        lead: 'Tìm tập nghiệm của bất phương trình bậc nhất:',
        formula: '3x − 11 > 10',
        options: [
          { id: 'A', text: 'x > 7', isKey: true },
          { id: 'B', text: 'x < 7', isKey: false },
          { id: 'C', text: 'x ≥ 7', isKey: false },
          { id: 'D', text: 'x > 6', isKey: false },
        ],
        solutionLines: [
          'Chuyển −11 sang vế phải được 3x > 21.',
          'Chia hai vế cho 3 > 0 thu được x > 7. Chọn A.',
        ],
      },
    },
    2: {
      primary: {
        lead: 'Tìm tập nghiệm của bất phương trình bậc nhất:',
        formula: '4x − 9 > 3',
        options: [
          { id: 'A', text: 'x > 2', isKey: false },
          { id: 'B', text: 'x < 3', isKey: false },
          { id: 'C', text: 'x ≥ 3', isKey: false },
          { id: 'D', text: 'x > 3', isKey: true },
        ],
        solutionLines: [
          'Chuyển −9 sang vế phải được 4x > 12.',
          'Chia hai vế cho 4 > 0 thu được x > 3. Chọn D.',
        ],
      },
      alt: {
        lead: 'Tìm tập nghiệm của bất phương trình bậc nhất:',
        formula: '4x − 5 > 19',
        options: [
          { id: 'A', text: 'x > 5', isKey: false },
          { id: 'B', text: 'x > 6', isKey: true },
          { id: 'C', text: 'x < 6', isKey: false },
          { id: 'D', text: 'x ≤ 6', isKey: false },
        ],
        solutionLines: [
          'Chuyển −5 sang vế phải được 4x > 24.',
          'Chia hai vế cho 4 > 0 thu được x > 6. Chọn B.',
        ],
      },
    },
    3: {
      primary: {
        lead: 'Tìm tập nghiệm của bất phương trình bậc nhất:',
        formula: '5x − 6 ≥ 14',
        options: [
          { id: 'A', text: 'x ≥ 4', isKey: true },
          { id: 'B', text: 'x > 4', isKey: false },
          { id: 'C', text: 'x ≤ 4', isKey: false },
          { id: 'D', text: 'x ≥ 5', isKey: false },
        ],
        solutionLines: [
          'Chuyển −6 sang vế phải được 5x ≥ 20.',
          'Chia hai vế cho 5 > 0 thu được x ≥ 4. Chọn A.',
        ],
      },
      alt: {
        lead: 'Tìm tập nghiệm của bất phương trình bậc nhất:',
        formula: '5x − 4 ≥ 21',
        options: [
          { id: 'A', text: 'x > 5', isKey: false },
          { id: 'B', text: 'x ≤ 5', isKey: false },
          { id: 'C', text: 'x ≥ 5', isKey: true },
          { id: 'D', text: 'x ≥ 4', isKey: false },
        ],
        solutionLines: [
          'Chuyển −4 sang vế phải được 5x ≥ 25.',
          'Chia hai vế cho 5 > 0 thu được x ≥ 5. Chọn C.',
        ],
      },
    },
    4: {
      primary: {
        lead: 'Tìm tập nghiệm của bất phương trình bậc nhất:',
        formula: '2x + 5 < 17',
        options: [
          { id: 'A', text: 'x > 6', isKey: false },
          { id: 'B', text: 'x < 6', isKey: true },
          { id: 'C', text: 'x ≤ 6', isKey: false },
          { id: 'D', text: 'x < 5', isKey: false },
        ],
        solutionLines: [
          'Chuyển 5 sang vế phải được 2x < 12.',
          'Chia hai vế cho 2 > 0 thu được x < 6. Chọn B.',
        ],
      },
      alt: {
        lead: 'Tìm tập nghiệm của bất phương trình bậc nhất:',
        formula: '2x + 3 < 19',
        options: [
          { id: 'A', text: 'x < 7', isKey: false },
          { id: 'B', text: 'x ≤ 8', isKey: false },
          { id: 'C', text: 'x > 8', isKey: false },
          { id: 'D', text: 'x < 8', isKey: true },
        ],
        solutionLines: [
          'Chuyển 3 sang vế phải được 2x < 16.',
          'Chia hai vế cho 2 > 0 thu được x < 8. Chọn D.',
        ],
      },
    },
  },
};

export const LONG_REVIEW_PAIR = {
  source: {
    id: 'Q1-LONG',
    number: 1,
    lead: 'Cho biểu thức đại số hai thành phần xác định với mọi x ≠ ±2 và x ≠ 3. Rút gọn biểu thức rồi tìm tất cả giá trị nguyên dương của x để biểu thức nhận giá trị nguyên:',
    formula: 'A = ((x² − 4) / (x − 2) + (x² − 6x + 9) / (x − 3)) − (x − 5)',
    options: [
      { id: 'A', text: 'A = x + 4 (với điều kiện x ≠ 2, x ≠ 3)', isKey: true },
      { id: 'B', text: 'A = x − 4 (với điều kiện x ≠ −2, x ≠ 3)', isKey: false },
      { id: 'C', text: 'A = 3x − 6 (với điều kiện x ≠ 2, x ≠ 3)', isKey: false },
      { id: 'D', text: 'A = x + 6 (với mọi số thực x)', isKey: false },
    ],
    solutionLines: [
      'Bước 1: Với x ≠ 2, phân tích tử thức thứ nhất được (x − 2)(x + 2) / (x − 2) = x + 2.',
      'Bước 2: Với x ≠ 3, hằng đẳng thức thứ hai cho (x − 3)² / (x − 3) = x − 3.',
      'Bước 3: Cộng hai thương rồi trừ (x − 5): (x + 2) + (x − 3) − x + 5 = x + 4.',
      'Đối chiếu các phương án và điều kiện xác định của phân thức gốc: chọn A.',
    ],
  },
  variant: {
    lead: 'Cho biểu thức đại số chứa tham số phân thức xác định với mọi x ≠ 5 và x ≠ −4. Hãy rút gọn biểu thức A(x) về dạng tối giản rồi đối chiếu tập giá trị:',
    formula: 'B = ((x² − 25) / (x − 5) + (x² + 8x + 16) / (x + 4)) − (x − 3)',
    options: [
      { id: 'A', text: 'B = x + 6 (với điều kiện x ≠ 5, x ≠ −4)', isKey: false },
      { id: 'B', text: 'B = x + 12 (với điều kiện x ≠ 5, x ≠ −4)', isKey: true },
      { id: 'C', text: 'B = 2x + 9 (với điều kiện x ≠ −5, x ≠ 4)', isKey: false },
      { id: 'D', text: 'B = x + 8 (với mọi số thực x)', isKey: false },
    ],
    solutionLines: [
      'Bước 1: Với x ≠ 5, rút gọn phân thức đầu: (x² − 25) / (x − 5) = (x − 5)(x + 5) / (x − 5) = x + 5.',
      'Bước 2: Với x ≠ −4, rút gọn bình phương tổng ở tử: (x + 4)² / (x + 4) = x + 4.',
      'Bước 3: Cộng hai kết quả thu được (x + 5) + (x + 4) = 2x + 9.',
      'Bước 4: Thực hiện phép trừ cho biểu thức (x − 3): (2x + 9) − (x − 3) = x + 12.',
      'Bước 5: Vì mẫu số ban đầu yêu cầu x − 5 ≠ 0 và x + 4 ≠ 0 nên giữ nguyên điều kiện x ≠ 5, x ≠ −4.',
      'Kết luận: B = x + 12 với x ≠ 5, x ≠ −4. Chọn phương án B.',
    ],
  },
};
