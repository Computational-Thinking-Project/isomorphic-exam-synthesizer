import { api } from './api.js';
import { fetchFinalizePreview } from './stage3PreviewService.js';

export const finalizeReceiptClient = {
  preview: fetchFinalizePreview,
  async receipt(sessionId, config) {
    const { data } = await api.get(`/sessions/${encodeURIComponent(sessionId)}/finalize/receipt`, {
      ...config, headers: { 'Cache-Control': 'no-store' },
    });
    return data;
  },
  async session(sessionId, config) {
    const { data } = await api.get(`/sessions/${encodeURIComponent(sessionId)}`, config);
    return data;
  },
  async approve(sessionId, revision, config) {
    // Proposed HTTP caller for Q05; backend write cutover must precede enabling the UI.
    const { data } = await api.post(`/sessions/${encodeURIComponent(sessionId)}/finalize/approve`,
      { preview_revision: revision }, { ...config, authReplay: false });
    return data;
  },
};
