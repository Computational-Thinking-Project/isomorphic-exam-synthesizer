// Thresholds are for the synthetic pilot. Calibrate on held-out paper scans before rollout.
const corners = ['top_left', 'top_right', 'bottom_right', 'bottom_left'];

function registrationCenters(cv, gray, own) {
  const binary = own(new cv.Mat());
  cv.threshold(gray, binary, 0, 255, cv.THRESH_BINARY_INV | cv.THRESH_OTSU);
  const contours = own(new cv.MatVector());
  const hierarchy = own(new cv.Mat());
  cv.findContours(binary, contours, hierarchy, cv.RETR_EXTERNAL, cv.CHAIN_APPROX_SIMPLE);
  const area = gray.cols * gray.rows;
  const picks = [[], [], [], []];
  for (let i = 0; i < contours.size(); i++) {
    const contour = contours.get(i);
    try {
      const { x, y, width, height } = cv.boundingRect(contour);
      const size = width * height;
      if (size < area * 0.00048 || size > area * 0.0025 ||
          width / height < 0.75 || width / height > 1.33 ||
          cv.contourArea(contour) < size * 0.67) continue;
      const cx = x + width / 2;
      const cy = y + height / 2;
      const nx = cx / gray.cols;
      const ny = cy / gray.rows;
      if ((nx > 0.22 && nx < 0.78) || (ny > 0.22 && ny < 0.78)) continue;
      // A contour can enclose a hollow digit box. Registration squares are solid.
      const interior = binary.roi(new cv.Rect(x, y, width, height));
      try {
        if (cv.countNonZero(interior) < size * 0.65) continue;
      } finally {
        interior.delete();
      }
      picks[ny < 0.5 ? (nx < 0.5 ? 0 : 1) : (nx < 0.5 ? 3 : 2)].push([cx, cy]);
    } finally {
      contour.delete();
    }
  }
  return picks.every((points) => points.length === 1) ? picks.map(([point]) => point) : null;
}

function darkness(gray, x, y, radius) {
  let inside = 0;
  let outside = 0;
  let n = 0;
  let m = 0;
  for (let row = Math.ceil(y - radius * 2); row <= y + radius * 2; row++) {
    for (let col = Math.ceil(x - radius * 2); col <= x + radius * 2; col++) {
      if (row < 0 || row >= gray.rows || col < 0 || col >= gray.cols) return NaN;
      const distance = (row - y) ** 2 + (col - x) ** 2;
      const pixel = gray.data[row * gray.cols + col];
      if (distance <= radius ** 2) {
        inside += pixel;
        n++;
      } else if (distance >= (radius * 1.75) ** 2 && distance <= (radius * 2) ** 2) {
        outside += pixel;
        m++;
      }
    }
  }
  return (outside / m - inside / n) / 255;
}

export function classifyMarks(scores) {
  if (scores.some((score) => !Number.isFinite(score))) return { status: 'INVALID', choice: null };
  const marked = scores.flatMap((score, i) => score >= 0.32 ? [i] : []);
  if (scores.some((score) => score > 0.13 && score < 0.32)) {
    return { status: 'AMBIGUOUS', choice: null };
  }
  if (marked.length === 1) return { status: 'SINGLE_MARK', choice: marked[0] };
  return { status: marked.length ? 'MULTIPLE_MARKS' : 'BLANK', choice: null };
}

export function recognizePage(cv, pixels, template, page) {
  const owned = [];
  const own = (value) => {
    owned.push(value);
    return value;
  };
  try {
    const gray = own(new cv.Mat());
    cv.cvtColor(own(cv.matFromImageData(pixels)), gray, cv.COLOR_RGBA2GRAY);
    const found = registrationCenters(cv, gray, own);
    if (!found) return null;
    const scale = 6;
    const [width, height] = template.page_mm.map((mm) => mm * scale);
    const [ox, oy] = template.orientation_marker.center_mm.map((mm) => mm * scale);
    const orientationRadius = template.orientation_marker.width_mm * scale * 0.37;
    const end = Math.round(template.orientation_marker.height_mm * scale * 0.38);
    const reach = Math.round(orientationRadius * 1.85);
    const markerWidth = reach * 2 + 1;
    const marker = own(new cv.Mat());
    function targetAt(left, top) {
      const points = corners.flatMap((corner) => {
        const [x, y] = template.markers.centers_mm[corner];
        return [x * scale - left, y * scale - top];
      });
      return own(cv.matFromArray(4, 1, cv.CV_32FC2, points));
    }
    const markerTarget = targetAt(ox - reach, oy - end);
    const validRotations = [];
    function warp(rotation, target, output, size) {
      const source = cv.matFromArray(4, 1, cv.CV_32FC2,
        corners.flatMap((_, i) => found[(rotation + i) % 4]));
      let transform;
      try {
        transform = cv.getPerspectiveTransform(source, target);
        cv.warpPerspective(gray, output, transform, size,
          cv.INTER_LINEAR, cv.BORDER_CONSTANT, new cv.Scalar(255));
      } finally {
        transform?.delete();
        source.delete();
      }
    }
    // Try each rotation on the orientation bar crop, then normalize the full sheet once.
    const markerSize = new cv.Size(markerWidth, end * 2 + 1);
    for (let rotation = 0; rotation < 4; rotation++) {
      warp(rotation, markerTarget, marker, markerSize);
      // Require a dark bar with paper on both sides of its short axis.
      const middleRow = end * markerWidth;
      const mid = marker.data[middleRow + reach];
      const upper = marker.data[reach];
      const lower = marker.data[2 * middleRow + reach];
      const left = marker.data[middleRow];
      const right = marker.data[middleRow + markerWidth - 1];
      if (Math.max(mid, upper, lower) < 90 && Math.min(left, right) > 150) {
        validRotations.push(rotation);
      }
    }
    if (validRotations.length !== 1) return null;
    const normalized = own(new cv.Mat());
    warp(validRotations[0], targetAt(0, 0), normalized, new cv.Size(width, height));
    const printedRadius = template.bubble_radius_mm * scale;
    function visibleRow(row) {
      return Object.values(row.bubbles).filter(([xMm, yMm]) => {
        let dark = 0;
        for (let i = 0; i < 24; i++) {
          const angle = i * Math.PI / 12;
          const shades = [0.82, 0.93, 1.03].map((ratio) => {
            const x = Math.round(xMm * scale + Math.cos(angle) * printedRadius * ratio);
            const y = Math.round(yMm * scale + Math.sin(angle) * printedRadius * ratio);
            return normalized.data[y * width + x];
          });
          if (Math.min(...shades) < 160) dark++;
        }
        return dark >= 15;
      }).length >= 3;
    }
    if (!template.answers.every(visibleRow) || template.extra_answers.some(visibleRow)) {
      return null;
    }
    const radius = printedRadius * 0.62;
    const sample = (point) => darkness(normalized, point[0] * scale, point[1] * scale, radius);
    function readDigits(field) {
      const digits = field.columns.map((column) => {
        const result = classifyMarks(column.map(({ center_mm }) => sample(center_mm)));
        return result.status === 'SINGLE_MARK' ? column[result.choice].value : null;
      });
      return digits.includes(null) ? null : digits.join('');
    }
    return {
      page,
      student_id: readDigits(template.student_id),
      exam_code: readDigits(template.exam_code),
      answers: template.answers.map(({ question_no, bubbles }) => {
        const labels = Object.keys(bubbles);
        const result = classifyMarks(labels.map((label) => sample(bubbles[label])));
        return { question_no, status: result.status, choice: labels[result.choice] ?? null };
      }),
    };
  } finally {
    for (const item of owned.reverse()) item.delete();
  }
}
