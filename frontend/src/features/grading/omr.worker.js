import opencv from '@techstark/opencv-js';
import { recognizePage } from './recognizePage.js';

self.onmessage = async ({ data: { page, pixels, template } }) => {
  try {
    const cv = await opencv;
    const result = recognizePage(cv, pixels, template, page);
    self.postMessage({ result });
  } catch {
    self.postMessage({ failed: true });
  }
};
