import opencv from '@techstark/opencv-js';
import { recognizePage } from './recognizePage.js';

let cv;
self.onmessage = async ({ data: { init, page, pixels, template } }) => {
  if (init) {
    try {
      cv = await opencv;
      self.postMessage({ ready: true });
    } catch {
      self.postMessage({ fatal: true });
    }
    return;
  }
  try {
    const result = recognizePage(cv, pixels, template, page);
    self.postMessage({ result });
  } catch {
    self.postMessage({ failed: true });
  }
};
