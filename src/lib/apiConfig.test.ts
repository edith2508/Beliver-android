import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { resolveApiBaseUrl, resolveApiUrl } from './apiConfig';

describe('apiConfig URL resolution for Web and Native Android', () => {
  it('uses same-origin relative API paths on Web when no VITE_API_BASE_URL is set', () => {
    assert.equal(resolveApiBaseUrl('', false), '');
    assert.equal(resolveApiUrl('/api/gemini/status', '', false), '/api/gemini/status');
    assert.equal(resolveApiUrl('api/health', '', false), '/api/health');
  });

  it('accepts configured HTTPS backend URLs on both Web and Native Android', () => {
    assert.equal(
      resolveApiBaseUrl('https://api.beliver.example.com///', true),
      'https://api.beliver.example.com'
    );
    assert.equal(
      resolveApiUrl('/api/gemini/status', 'https://api.beliver.example.com/', true),
      'https://api.beliver.example.com/api/gemini/status'
    );
  });

  it('rejects localhost, loopback, and insecure HTTP endpoints inside Native Android APKs', () => {
    assert.equal(resolveApiBaseUrl('http://localhost:3000', true), '');
    assert.equal(resolveApiBaseUrl('https://localhost:3000', true), '');
    assert.equal(resolveApiBaseUrl('https://127.0.0.1:3000', true), '');
    assert.equal(resolveApiBaseUrl('http://api.beliver.example.com', true), '');
    assert.equal(resolveApiUrl('/api/gemini/status', 'http://localhost:3000', true), null);
    assert.equal(resolveApiUrl('/api/gemini/status', '', true), null);
  });
});
