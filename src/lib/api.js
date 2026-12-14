/**
 * Uygulama API istemcisi: oturum çerezlerini otomatik gönderir ve JSON
 * hatalarını düzenli { ok, status, data } nesnesine dönüştürür.
 */
export async function apiRequest(path, { method = 'GET', body } = {}) {
  try {
    const response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: body !== undefined ? { 'Content-Type': 'application/json', Accept: 'application/json' } : { Accept: 'application/json' },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const data = await response.json().catch(() => ({}));
    return { ok: response.ok, status: response.status, data };
  } catch {
    return { ok: false, status: 0, data: { error: 'network' } };
  }
}
