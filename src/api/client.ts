// Typed API client. Types are generated from ../receiptvault-api/openapi.yaml
// by `npm run generate:api`; keep that file in sync with the API contract.
import type { components, operations } from './schema';
import { config } from '../auth/config';
import { AuthError, clearSession, getAccessToken } from '../auth/session';

export type Receipt = components['schemas']['Receipt'];
export type ReceiptDetail = components['schemas']['ReceiptDetail'];
export type ReceiptPage = components['schemas']['ReceiptPage'];
export type ReceiptStatus = components['schemas']['ReceiptStatus'];
export type LineItem = components['schemas']['LineItem'];
export type OcrConfidence = components['schemas']['OcrConfidence'];
export type Me = components['schemas']['Me'];
export type UploadRequest = components['schemas']['UploadRequest'];
export type CreateReceiptRequest = components['schemas']['CreateReceiptRequest'];
export type UpdateReceiptRequest = components['schemas']['UpdateReceiptRequest'];
export type SearchQuery = NonNullable<operations['searchReceipts']['parameters']['query']>;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await getAccessToken();
  if (!token) throw new AuthError('Please sign in again.');

  const headers = new Headers(init?.headers);
  if (init?.body) headers.set('Content-Type', 'application/json');
  headers.set('Authorization', `Bearer ${token}`);

  const fetchRequest = async (requestHeaders: Headers): Promise<Response> => {
    try {
      return await fetch(`${config.apiUrl}${path}`, { ...init, headers: requestHeaders });
    } catch {
      throw new ApiError(0, 'network_error', 'Could not reach ReceiptVault. Check your connection.');
    }
  };

  let response = await fetchRequest(headers);
  if (response.status === 401) {
    const refreshedToken = await getAccessToken({ forceRefresh: true });
    if (!refreshedToken) throw new AuthError('Please sign in again.');
    headers.set('Authorization', `Bearer ${refreshedToken}`);
    response = await fetchRequest(headers);
    if (response.status === 401) {
      clearSession();
      throw new AuthError('Your session expired. Please sign in again.');
    }
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as components['schemas']['Error'] | null;
    throw new ApiError(
      response.status,
      body?.error.code ?? 'request_failed',
      body?.error.message ?? `Request failed (${response.status})`,
    );
  }
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
}

function searchPath(query: SearchQuery): string {
  const q = new URLSearchParams();
  if (query.vendor) q.set('vendor', query.vendor);
  if (query.from) q.set('from', query.from);
  if (query.to) q.set('to', query.to);
  if (query.minTotal !== undefined) q.set('minTotal', String(query.minTotal));
  if (query.maxTotal !== undefined) q.set('maxTotal', String(query.maxTotal));
  if (query.currency) q.set('currency', query.currency);
  // The HTTP API joins repeated `status` parameters with commas.
  if (query.status?.length) q.set('status', query.status.join(','));
  if (query.limit !== undefined) q.set('limit', String(query.limit));
  if (query.cursor) q.set('cursor', query.cursor);
  return `/receipts?${q.toString()}`;
}

export const api = {
  me: () => request<Me>('/me'),

  createUploads: (body: UploadRequest) =>
    request<components['schemas']['UploadResponse']>('/uploads', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  createReceipt: (body: CreateReceiptRequest) =>
    request<Receipt>('/receipts', { method: 'POST', body: JSON.stringify(body) }),

  search: (query: SearchQuery = {}) => request<ReceiptPage>(searchPath(query)),

  getReceipt: (id: string) => request<ReceiptDetail>(`/receipts/${encodeURIComponent(id)}`),

  updateReceipt: (id: string, body: UpdateReceiptRequest) =>
    request<ReceiptDetail>(`/receipts/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),

  deleteReceipt: (id: string) =>
    request<void>(`/receipts/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  /** S3 presigned PUT. The browser sets Content-Length from the blob's exact size,
   * which matches the signed value; CORS allows content-type and content-length. */
  uploadPage: async (url: string, blob: Blob): Promise<void> => {
    const response = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/jpeg' },
      body: blob,
    });
    if (!response.ok) {
      throw new ApiError(response.status, 'upload_failed', `Image upload failed (${response.status})`);
    }
  },
};
