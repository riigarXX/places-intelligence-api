/** Todos los textos de la API son no fiables: solo se generan enlaces que superen estas comprobaciones. */

export function safeWebUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value.trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

/** Excluye `?`, `&` y `%`, que permitirían inyectar asunto, destinatarios o cuerpo en el `mailto:`. */
const EMAIL = /^[A-Za-z0-9._+'-]+@[\p{L}\p{N}-]+(\.[\p{L}\p{N}-]+)+$/u;

export function safeEmail(value: string | null): string | null {
  const email = value?.trim();
  return email && EMAIL.test(email) ? email : null;
}

export function mailtoHref(value: string | null): string | null {
  const email = safeEmail(value);
  return email ? `mailto:${email}` : null;
}

/** Algunas fuentes separan varios teléfonos con `;` o `,`: se usa el primero. */
export function safePhone(value: string | null): string | null {
  const first = value?.split(/[;,/]/)[0]?.trim();
  if (!first || !/^\+?[\d\s().-]+$/.test(first)) return null;
  const compact = first.replace(/[^\d+]/g, '');
  return compact.replace('+', '').length >= 3 ? compact : null;
}

export function telHref(value: string | null): string | null {
  const phone = safePhone(value);
  return phone ? `tel:${phone}` : null;
}
