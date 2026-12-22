import { api } from './api.js';

/** A blank source file with the chosen number of questions in each part. */
export async function downloadSourceTemplate(format, counts, { signal } = {}) {
  const { data } = await api.get(`/source-templates/${format}`, { params: counts, signal, responseType: 'blob' });
  return data;
}
