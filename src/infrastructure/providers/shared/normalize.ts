/** Devuelve una URL http(s) válida, añadiendo `https://` si falta el esquema; `null` en otro caso. */
export function toWebUrl(raw: string | undefined): string | null {
  const first = raw?.split(';')[0]?.trim();
  if (!first || /\s/.test(first)) return null;
  const candidate = /^[a-z][a-z0-9+.-]*:/i.test(first) ? first : `https://${first}`;
  try {
    const url = new URL(candidate);
    const isWeb = url.protocol === 'http:' || url.protocol === 'https:';
    return isWeb && url.hostname.includes('.') ? url.href : null;
  } catch {
    return null;
  }
}
