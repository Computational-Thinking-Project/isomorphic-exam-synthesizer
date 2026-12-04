import { api } from './api.js';
import { readMetadata } from '../features/settings/examMetadata.js';

export const examSettingsClient = {
  async load({ signal }) {
    const response = await api.get('/users/me/settings', { signal });
    return readMetadata(response.data);
  },
  async save(patch, { signal }) {
    const response = await api.patch('/users/me/settings', patch, { signal, authReplay: false });
    return readMetadata(response.data);
  },
};
