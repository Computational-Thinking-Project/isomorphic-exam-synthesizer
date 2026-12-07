export function resolveApiBaseUrl(rawBaseUrl = import.meta.env?.VITE_API_BASE_URL) {
    const normalized = typeof rawBaseUrl === 'string' ? rawBaseUrl.trim() : '';
    if (!normalized) return '/api';
    return normalized.replace(/\/+$/, '') || '/api';
}

export const API_BASE_URL = resolveApiBaseUrl();
