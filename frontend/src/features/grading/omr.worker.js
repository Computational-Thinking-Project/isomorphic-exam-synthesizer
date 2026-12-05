import opencv from '@techstark/opencv-js';
import { recognizePage } from './recognizePage.js';

self.onmessage = async ({ data: { page, pixels, template } }) => {
  let cv;
  try {
    cv = await opencv;
  } catch {
    self.postMessage({ fatal: true });
    return;
  }
  try {
    const result = recognizePage(cv, pixels, template, page);
    self.postMessage({ result });
  } catch {
    self.postMessage({ failed: true });
  }
};
