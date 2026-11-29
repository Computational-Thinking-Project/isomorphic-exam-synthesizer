import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { cameraMatrix, createPaperMesh, updatePaperMesh, project } from '../../src/studies/paper-fold/geometry.js';

// Geometry-only CPU reference. This does not exercise Chrome, GLSL, texture upload or GPU rendering.
const folder = path.dirname(fileURLToPath(import.meta.url));
const cellWidth = 460, cellHeight = 330, top = 38;
const width = cellWidth * 3, height = cellHeight * 2 + top;
const pixels = Buffer.alloc(width * height * 3);
for (let i = 0; i < pixels.length; i += 3) { pixels[i] = 247; pixels[i + 1] = 243; pixels[i + 2] = 232; }
const depth = new Float64Array(width * height); depth.fill(Infinity);
const mesh = createPaperMesh();
const matrix = cameraMatrix(cellWidth / (cellHeight - 20));
const dot = (a, b) => a.reduce((sum, value, i) => sum + value * b[i], 0);
const normalise = (v) => { const length = Math.hypot(...v); return v.map((n) => n / length); };
const light = normalise([-0.45, 0.85, 0.4]);
for (let frame = 0; frame < 6; frame++) {
  updatePaperMesh(mesh, frame / 5);
  const left = frame % 3 * cellWidth, offsetY = Math.floor(frame / 3) * cellHeight + top;
  const vertices = [];
  for (let v = 0; v < mesh.count; v++) {
    const point = Array.from(mesh.positions.subarray(v * 3, v * 3 + 3));
    const ndc = project(point, matrix);
    vertices.push([left + (ndc[0] + 1) * cellWidth / 2, offsetY + (1 - ndc[1]) * (cellHeight - 20) / 2, ndc[2]]);
  }
  for (let triangle = 0; triangle < mesh.indices.length; triangle += 3) {
    const indexes = Array.from(mesh.indices.subarray(triangle, triangle + 3));
    const [a, b, c] = indexes.map((v) => vertices[v]);
    const area = (b[1] - c[1]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[1] - c[1]);
    if (Math.abs(area) < 0.000001) continue;
    const n = normalise([0, 1, 2].map((axis) => indexes.reduce((sum, v) => sum + mesh.normals[v * 3 + axis], 0)));
    if (dot(n, [0.6, 0.3, 0.7]) < 0) n.forEach((_, i) => { n[i] *= -1; });
    const shade = Math.max(0, dot(n, light));
    const color = [0.975, 0.95, 0.89].map((base, axis) => Math.min(255, Math.round(255 * base * ([0.56, 0.47, 0.35][axis] + [0.44, 0.48, 0.53][axis] * shade))));
    const x0 = Math.max(left, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(left + cellWidth - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
    const y0 = Math.max(offsetY, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(offsetY + cellHeight - 21, Math.ceil(Math.max(a[1], b[1], c[1])));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const u = ((b[1] - c[1]) * (x + 0.5 - c[0]) + (c[0] - b[0]) * (y + 0.5 - c[1])) / area;
      const v = ((c[1] - a[1]) * (x + 0.5 - c[0]) + (a[0] - c[0]) * (y + 0.5 - c[1])) / area;
      const w = 1 - u - v;
      if (u < 0 || v < 0 || w < 0) continue;
      const z = u * a[2] + v * b[2] + w * c[2], index = y * width + x;
      if (z >= depth[index]) continue;
      depth[index] = z; pixels.set(color, index * 3);
    }
  }
}
const font = "fontfile='C\\:/Windows/Fonts/arial.ttf'";
const filters = [`drawtext=${font}:text='CPU REFERENCE - NOT BROWSER QA':fontsize=18:fontcolor=0x48443b:x=20:y=10`];
for (let i = 0; i < 6; i++) filters.push(`drawtext=${font}:text='${i * 20} percent':fontsize=15:fontcolor=0x48443b:x=${i % 3 * cellWidth + 20}:y=${Math.floor(i / 3) * cellHeight + top + cellHeight - 20}`);
const ppm = Buffer.concat([Buffer.from(`P6\n${width} ${height}\n255\n`), pixels]);
execFileSync('ffmpeg', ['-v', 'error', '-f', 'image2pipe', '-i', 'pipe:0', '-vf', filters.join(','), '-frames:v', '1', '-y', path.join(folder, 'cpu-reference.png')], { input: ppm });
console.log('Rendered geometry-only CPU reference, 6 samples. Not browser evidence.');
