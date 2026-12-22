// Starting thresholds; real scan acceptance remains a separate manual check.
const corners = ['top_left', 'top_right', 'bottom_right', 'bottom_left'];
const scale = 6;
const MARKED_DARKNESS = 0.30, MARKED_FILL = 0.65;
const EMPTY_DARKNESS = 0.08, EMPTY_FILL = 0.20;
const clamp = value => Math.max(0, Math.min(1, value));

function median(values) {
  if (!values.length || values.some(value => !Number.isFinite(value))) return NaN;
  values.sort((a, b) => a - b);
  const middle = Math.floor(values.length / 2);
  return values.length % 2 ? values[middle] : (values[middle - 1] + values[middle]) / 2;
}

// Direct byte reads are limited to full, continuous grayscale 8-bit Mats.
// Contour ROIs use OpenCV operations which respect their row stride.
function grayPixels(cv, mat) {
  if (mat.type() !== cv.CV_8UC1 || !mat.isContinuous()
      || mat.data.length !== mat.rows * mat.cols) return null;
  const data = mat.data;
  return { width: mat.cols, height: mat.rows, at(x, y) {
    x = Math.round(x); y = Math.round(y);
    return x >= 0 && y >= 0 && x < mat.cols && y < mat.rows ? data[y * mat.cols + x] : NaN;
  } };
}

function rectanglePixels(image, cx, cy, width, height) {
  if (!image || ![cx, cy, width, height].every(Number.isFinite) || width <= 0 || height <= 0
      || cx - width / 2 < 0 || cy - height / 2 < 0
      || cx + width / 2 >= image.width || cy + height / 2 >= image.height) return [];
  const values = [];
  for (let y = Math.ceil(cy - height / 2); y <= cy + height / 2; y++) {
    for (let x = Math.ceil(cx - width / 2); x <= cx + width / 2; x++) values.push(image.at(x, y));
  }
  return values;
}

function registrationCenters(cv, gray, template, adaptive) {
  let binary, contours, hierarchy;
  try {
    binary = new cv.Mat();
    contours = new cv.MatVector();
    hierarchy = new cv.Mat();
    if (adaptive) {
      const [shortSide, longSide] = [gray.cols, gray.rows].sort((a, b) => a - b);
      const rasterScale = Math.min(shortSide / 1654, longSide / 2339);
      const block = Math.max(15, Math.min(61, Math.round(31 * rasterScale) | 1));
      cv.adaptiveThreshold(gray, binary, 255, cv.ADAPTIVE_THRESH_GAUSSIAN_C, cv.THRESH_BINARY_INV, block, 7);
    } else cv.threshold(gray, binary, 0, 255, cv.THRESH_BINARY_INV | cv.THRESH_OTSU);
    cv.findContours(binary, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
    const area = gray.cols * gray.rows, picks = [[], [], [], []];
    for (let i = 0; i < contours.size(); i++) {
      const contour = contours.get(i);
      try {
        const { x, y, width, height } = cv.boundingRect(contour);
        const size = width * height, contourArea = cv.contourArea(contour), rectangularity = contourArea / size;
        if (size < area * 0.00048 || size > area * 0.0025 || width / height < 0.75
            || width / height > 1.33 || rectangularity < 0.67) continue;
        const center = [x + width / 2, y + height / 2];
        const nx = center[0] / gray.cols, ny = center[1] / gray.rows;
        if ((nx > 0.22 && nx < 0.78) || (ny > 0.22 && ny < 0.78)) continue;
        const interior = binary.roi(new cv.Rect(x, y, width, height));
        let density;
        try { density = cv.countNonZero(interior) / size; } finally { interior.delete(); }
        if (density < 0.65) continue;
        const score = rectangularity + density - Math.abs(Math.log(width / height))
          - Math.abs(Math.log(size / (area * 0.001))) * 0.12
          - (Math.min(nx, 1 - nx) + Math.min(ny, 1 - ny)) * 0.5;
        picks[ny < 0.5 ? (nx < 0.5 ? 0 : 1) : (nx < 0.5 ? 3 : 2)]
          .push({ center, width, height, area: contourArea, rectangularity, density, score });
      } finally { contour.delete(); }
    }
    if (picks.some(list => !list.length)) return [];
    for (const list of picks) { list.sort((a, b) => b.score - a.score); list.splice(3); }
    const combinations = [], distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const horizontal = template.markers.centers_mm.top_right[0] - template.markers.centers_mm.top_left[0];
    const vertical = template.markers.centers_mm.bottom_left[1] - template.markers.centers_mm.top_left[1];
    for (const a of picks[0]) for (const b of picks[1]) for (const c of picks[2]) for (const d of picks[3]) {
      const candidates = [a, b, c, d], points = candidates.map(item => item.center);
      const crosses = points.map((p, i) => {
        const q = points[(i + 1) % 4], r = points[(i + 2) % 4];
        return (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]);
      });
      if (crosses.some(value => value < area * 0.02)) continue;
      const sizes = candidates.map(item => Math.sqrt(item.width * item.height));
      if (Math.max(...sizes) / Math.min(...sizes) > 1.6) continue;
      const edges = points.map((point, i) => distance(point, points[(i + 1) % 4]));
      if (Math.max(edges[0], edges[2]) / Math.min(edges[0], edges[2]) > 1.7
          || Math.max(edges[1], edges[3]) / Math.min(edges[1], edges[3]) > 1.7) continue;
      const side = sizes.reduce((sum, value) => sum + value, 0) / 4;
      // Sort both axes: portrait and landscape marker spans are equivalent
      // until the orientation bar resolves the physical page rotation.
      const observed = [Math.sqrt(edges[0] * edges[2]) / side, Math.sqrt(edges[1] * edges[3]) / side].sort((x, y) => x - y);
      const expected = [horizontal / template.markers.size_mm, vertical / template.markers.size_mm].sort((x, y) => x - y);
      if (observed.some((value, i) => Math.abs(value / expected[i] - 1) > 0.30)) continue;
      combinations.push({ points, score: candidates.reduce((sum, item) => sum + item.score, 0) / 4 });
    }
    return combinations.sort((a, b) => b.score - a.score);
  } finally { hierarchy?.delete(); contours?.delete(); binary?.delete(); }
}

function orientationEvidence(image, markerWidth, markerHeight) {
  if (!image) return null;
  const cx = (image.width - 1) / 2, cy = (image.height - 1) / 2;
  const core = rectanglePixels(image, cx, cy, markerWidth * 0.60, markerHeight * 0.70);
  const left = rectanglePixels(image, cx - markerWidth * 0.85, cy, markerWidth * 0.25, markerHeight * 0.70);
  const right = rectanglePixels(image, cx + markerWidth * 0.85, cy, markerWidth * 0.25, markerHeight * 0.70);
  const top = rectanglePixels(image, cx, cy - markerHeight * 0.67, markerWidth * 0.60, markerHeight * 0.15);
  const bottom = rectanglePixels(image, cx, cy + markerHeight * 0.67, markerWidth * 0.60, markerHeight * 0.15);
  const black = median(core), l = median(left), r = median(right), background = Math.min(l, r);
  if (![black, l, r, median(top), median(bottom)].every(Number.isFinite)
      || background - black < 80 || median(top) - black < 80 || median(bottom) - black < 80) return null;
  const coverage = core.filter(pixel => pixel <= (black + background) / 2).length / core.length;
  return coverage >= 0.80 ? coverage + (background - black) / 255 : null;
}

function bubbleFeatures(image, x, y, radius, black) {
  const outside = radius * 1.45;
  if (!image || ![x, y, radius, black].every(Number.isFinite) || radius <= 0
      || x - outside < 0 || y - outside < 0 || x + outside >= image.width || y + outside >= image.height) return null;
  const core = [], background = [];
  for (let row = Math.ceil(y - outside); row <= y + outside; row++) {
    for (let col = Math.ceil(x - outside); col <= x + outside; col++) {
      const squared = (row - y) ** 2 + (col - x) ** 2;
      if (squared <= (radius * 0.70) ** 2) core.push(image.at(col, row));
      else if (squared >= (radius * 1.22) ** 2 && squared <= outside ** 2) background.push(image.at(col, row));
    }
  }
  if (core.length < Math.PI * (radius * 0.70) ** 2 * 0.8
      || background.length < Math.PI * (outside ** 2 - (radius * 1.22) ** 2) * 0.8) return null;
  const paper = median(background);
  if (!Number.isFinite(paper) || paper - black < 80 || core.some(pixel => !Number.isFinite(pixel))) return null;
  const ink = core.map(pixel => clamp((paper - pixel) / (paper - black)));
  return { darkness: median(ink), fillRatio: ink.filter(value => value >= 0.22).length / ink.length };
}

function borderEvidence(image, x, y, radius, black) {
  if (x - radius * 1.45 < 0 || y - radius * 1.45 < 0
      || x + radius * 1.45 >= image.width || y + radius * 1.45 >= image.height) return null;
  const background = [];
  for (let i = 0; i < 24; i++) {
    const angle = i * Math.PI / 12;
    for (const ratio of [1.22, 1.33, 1.45]) background.push(image.at(x + Math.cos(angle) * radius * ratio, y + Math.sin(angle) * radius * ratio));
  }
  const paper = median(background), contrast = paper - black;
  if (!Number.isFinite(contrast) || contrast < 80) return null;
  let directions = 0, outsidePaper = 0, score = 0;
  for (let i = 0; i < 24; i++) {
    const angle = i * Math.PI / 12, dx = Math.cos(angle), dy = Math.sin(angle);
    const shades = [0.75, 0.825, 0.90, 0.975, 1.05, 1.125, 1.20]
      .map(ratio => clamp((paper - image.at(x + dx * radius * ratio, y + dy * radius * ratio)) / contrast));
    if (Math.max(...shades) >= 0.30) directions++;
    // Optimize only the printed rim, never the interior darkness or digit ink.
    score += (shades[2] + shades[3] + shades[4]) / 3;
    if ((paper - image.at(x + dx * radius * 1.40, y + dy * radius * 1.40)) / contrast <= 0.20) outsidePaper++;
  }
  return { visible: directions >= 15 && outsidePaper >= 18, score: score / 24 };
}

function regionOffset(image, points, radius, black) {
  if (!points.length) return null;
  const candidates = [];
  for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
    const evidence = points.map(([x, y]) => borderEvidence(image, x * scale + dx, y * scale + dy, radius, black));
    const supported = evidence.filter(item => item?.visible);
    if (supported.length < Math.max(3, Math.ceil(points.length * 0.60))) continue;
      // Keep the score on the same scale as the visibility fraction. Missing
      // bubbles cannot make a weak offset look competitive with a well-backed
      // one, while the explicit support floor still tolerates obscured marks.
      const score = supported.reduce((sum, item) => sum + item.score, 0) / supported.length
        * supported.length / points.length;
    candidates.push({ dx, dy, score });
  }
  candidates.sort((a, b) => b.score - a.score || Math.hypot(a.dx, a.dy) - Math.hypot(b.dx, b.dy));
  const best = candidates[0];
  if (!best || best.score < 0.20) return null;
  // Treat adjacent near-equal raster offsets as one broad optimum. Reject
  // only when another disconnected set of offsets supports a competing
  // alignment; isolated noisy pixels do not create a second hypothesis.
  // A rasterized circular rim can produce near-equal peaks
  // separated by a small gap in the offset search grid.
// Near-equal offsets may form a compact raster plateau
// with gaps between individual candidates.
const nearBest = candidates.filter(
  item => best.score - item.score < 0.015
);

// Reject hypotheses spread across a large image region.
const xs = nearBest.map(item => item.dx);
const ys = nearBest.map(item => item.dy);

if (
  Math.max(...xs) - Math.min(...xs) > 4 ||
  Math.max(...ys) - Math.min(...ys) > 4
) {
  return null;
}

// Check connectivity with a 2-pixel neighborhood.
const visited = new Set([0]);
const pending = [0];

  while (pending.length) {
    const current = nearBest[pending.pop()];

    for (let i = 0; i < nearBest.length; i++) {
      if (visited.has(i)) continue;

      const candidate = nearBest[i];

      if (
        Math.abs(candidate.dx - current.dx) <= 2 &&
        Math.abs(candidate.dy - current.dy) <= 2
      ) {
        visited.add(i);
        pending.push(i);
      }
    }
  }

  if (visited.size !== nearBest.length) {
    return null;
  }

  return best;
}

export function classifyMarks(samples) {
  if (!Array.isArray(samples) || !samples.length || Array.from(samples).some(sample => !sample
      || !Number.isFinite(sample.darkness) || !Number.isFinite(sample.fillRatio)
      || sample.darkness < 0 || sample.darkness > 1 || sample.fillRatio < 0 || sample.fillRatio > 1)) {
    return { status: 'INVALID', choice: null };
  }
  const marked = [];
  let uncertain = false;
  samples.forEach(({ darkness, fillRatio }, index) => {
    if (darkness >= MARKED_DARKNESS && fillRatio >= MARKED_FILL) marked.push(index);
    else if (!(darkness <= EMPTY_DARKNESS && fillRatio <= EMPTY_FILL)) uncertain = true;
  });
  if (uncertain) return { status: 'AMBIGUOUS', choice: null };
  if (marked.length === 1) return { status: 'SINGLE_MARK', choice: marked[0] };
  return { status: marked.length ? 'MULTIPLE_MARKS' : 'BLANK', choice: null };
}

/** Every printed bubble of a question, in any part of the sheet. */
export function answerPoints(answer) {
  if (answer.rows) return answer.rows.flatMap(row => Object.values(row.bubbles));
  if (answer.columns) return answer.columns.flatMap(column => column.map(item => item.center_mm));
  return Object.values(answer.bubbles);
}

const unread = statuses => ['INVALID', 'AMBIGUOUS'].find(status => statuses.includes(status));

/**
 * Part II. One character per statement: T, F, '-' for no mark, '*' for both bubbles.
 * The server scores each statement, so only an unclear mark needs the teacher.
 */
export function readStatements(marks) {
  const status = unread(marks.map(mark => mark.status));
  if (status) return { status, choice: null };
  const text = marks.map(mark => ({ BLANK: '-', MULTIPLE_MARKS: '*' })[mark.status] ?? 'TF'[mark.choice]).join('');
  return text === '----' ? { status: 'BLANK', choice: null } : { status: 'SINGLE_MARK', choice: null, statements: text };
}

/** Part III. `characters` holds the marked character of each column, null when blank. */
export function readShortAnswer(marks, characters) {
  const statuses = marks.map(mark => mark.status), status = unread(statuses);
  if (status) return { status, choice: null };
  if (statuses.includes('MULTIPLE_MARKS')) return { status: 'MULTIPLE_MARKS', choice: null };
  const text = characters.map(value => value ?? ' ').join('').trim();
  if (!text) return { status: 'BLANK', choice: null };
  // A gap or a misplaced sign is not a number; the teacher decides what was meant.
  if (!/^-?[0-9]+(,[0-9]+)?$/.test(text)) return { status: 'INVALID', choice: null };
  return { status: 'SINGLE_MARK', choice: null, value: text };
}

export function recognizePage(cv, pixels, template, page, onDiagnostic) {
  const owned = [];
  const own = value => { owned.push(value); return value; };
  const reject = reason => { onDiagnostic?.(reason); return null; };
  try {
    const gray = own(new cv.Mat());
    const rgba = cv.matFromImageData(pixels);
    try { cv.cvtColor(rgba, gray, cv.COLOR_RGBA2GRAY); } finally { rgba.delete(); }
    if (!grayPixels(cv, gray)) return reject('ALIGNMENT_FAILED');
    const [width, height] = template.page_mm.map(mm => Math.round(mm * scale));
    const [ox, oy] = template.orientation_marker.center_mm.map(mm => mm * scale);
    const barWidth = template.orientation_marker.width_mm * scale, barHeight = template.orientation_marker.height_mm * scale;
    const halfWidth = Math.ceil(barWidth * 1.15), halfHeight = Math.ceil(barHeight * 0.85);
    const marker = own(new cv.Mat());
    function targetAt(left, top) {
      return own(cv.matFromArray(4, 1, cv.CV_32FC2, corners.flatMap(corner => {
        const [x, y] = template.markers.centers_mm[corner];
        return [x * scale - left, y * scale - top];
      })));
    }
    const cropTarget = targetAt(ox - halfWidth, oy - halfHeight);
    function warp(found, rotation, target, output, size) {
      const source = cv.matFromArray(4, 1, cv.CV_32FC2, corners.flatMap((_, i) => found[(rotation + i) % 4]));
      let transform;
      try {
        transform = cv.getPerspectiveTransform(source, target);
        cv.warpPerspective(gray, output, transform, size, cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(255));
      } finally { transform?.delete(); source.delete(); }
    }
    let selected = null, geometryFound = false;
    // Each threshold has at most 3^4 marker combinations and 324 crop warps.
    // Only one adaptive fallback is allowed; normalize the full page just once.
    for (const adaptive of [false, true]) {
      const combinations = registrationCenters(cv, gray, template, adaptive);
      if (combinations.length) geometryFound = true;
      const valid = [];
      for (const combination of combinations) {
        if (valid.length && combination.score < valid[0].score - 0.12) break;
        const rotations = [];
        for (let rotation = 0; rotation < 4; rotation++) {
          warp(combination.points, rotation, cropTarget, marker, new cv.Size(halfWidth * 2 + 1, halfHeight * 2 + 1));
          const evidence = orientationEvidence(grayPixels(cv, marker), barWidth, barHeight);
          if (evidence !== null) rotations.push({ rotation, evidence });
        }
        if (rotations.length === 1) valid.push({ ...combination, ...rotations[0] });
      }
      if (valid.length) {
        valid.sort((a, b) => b.score - a.score || b.evidence - a.evidence);
        if (valid.length > 1 && valid[0].score - valid[1].score < 0.05
            && Math.abs(valid[0].evidence - valid[1].evidence) < 0.10) return reject('MARKERS_NOT_FOUND');
        selected = valid[0];
        break;
      }
    }
    if (!selected) return reject(geometryFound ? 'ORIENTATION_NOT_FOUND' : 'MARKERS_NOT_FOUND');
    const normalized = own(new cv.Mat());
    warp(selected.points, selected.rotation, targetAt(0, 0), normalized, new cv.Size(width, height));
    const image = grayPixels(cv, normalized);
    if (!image) return reject('ALIGNMENT_FAILED');
    const markerCore = corners.flatMap(corner => {
      const [x, y] = template.markers.centers_mm[corner], side = template.markers.size_mm * scale * 0.60;
      return rectanglePixels(image, x * scale, y * scale, side, side);
    });
    const black = median(markerCore);
    if (!Number.isFinite(black)) return reject('ALIGNMENT_FAILED');
    const radius = template.bubble_radius_mm * scale;
    const studentPoints = template.student_id.columns.flatMap(column => column.map(item => item.center_mm));
    const examPoints = template.exam_code.columns.flatMap(column => column.map(item => item.center_mm));
    const studentOffset = regionOffset(image, studentPoints, radius, black);
    const examOffset = regionOffset(image, examPoints, radius, black);
    // Each part is a separate region of the sheet and aligns on its own.
    const answerOffsets = new Map();
    for (const type of new Set(template.answers.map(answer => answer.type))) {
      answerOffsets.set(type, regionOffset(image,
        template.answers.filter(answer => answer.type === type).flatMap(answerPoints), radius, black));
    }
    if (!studentOffset) return reject('STUDENT_ALIGNMENT_FAILED');
    if (!examOffset) return reject('EXAM_ALIGNMENT_FAILED');
    if ([...answerOffsets.values()].includes(null)) return reject('ANSWER_ALIGNMENT_FAILED');
    const offsetOf = answer => answerOffsets.get(answer.type) ?? { dx: 0, dy: 0 };
    const visibleBubble = (point, offset) => borderEvidence(image, point[0] * scale + offset.dx,
      point[1] * scale + offset.dy, radius, black)?.visible === true;
    const visibleRow = answer => {
      const points = answerPoints(answer);
      return points.filter(point => visibleBubble(point, offsetOf(answer))).length >= points.length * 0.75;
    };
    if (!template.answers.every(visibleRow) || (template.extra_answers || []).some(visibleRow)
        || !studentPoints.every(point => visibleBubble(point, studentOffset))
        || !examPoints.every(point => visibleBubble(point, examOffset))) return reject('LAYOUT_MISMATCH');
    const sample = (point, offset) => visibleBubble(point, offset) ? bubbleFeatures(image,
      point[0] * scale + offset.dx, point[1] * scale + offset.dy, radius, black) : null;
    function readDigits(field, offset) {
      const digits = field.columns.map(column => {
        const result = classifyMarks(column.map(({ center_mm }) => sample(center_mm, offset)));
        return result.status === 'SINGLE_MARK' ? column[result.choice].value : null;
      });
      return digits.includes(null) ? null : digits.join('');
    }
    return { page, student_id: readDigits(template.student_id, studentOffset), exam_code: readDigits(template.exam_code, examOffset),
      answers: template.answers.map((answer) => {
        const { question_no, bubbles } = answer, answerOffset = offsetOf(answer);
        const marks = lists => lists.map(points => classifyMarks(points.map(point => sample(point, answerOffset))));
        if (answer.rows) {
          return { question_no, ...readStatements(marks(answer.rows.map(row => [row.bubbles.T, row.bubbles.F]))) };
        }
        if (answer.columns) {
          const read = marks(answer.columns.map(column => column.map(item => item.center_mm)));
          return { question_no, ...readShortAnswer(read,
            read.map((mark, i) => (mark.status === 'SINGLE_MARK' ? answer.columns[i][mark.choice].value : null))) };
        }
        const labels = Object.keys(bubbles), result = classifyMarks(labels.map(label => sample(bubbles[label], answerOffset)));
        return { question_no, status: result.status, choice: result.status === 'SINGLE_MARK' ? labels[result.choice] : null };
      }) };
  } finally { for (const item of owned.reverse()) item.delete(); }
}
