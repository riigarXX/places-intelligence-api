import { describe, expect, it } from 'vitest';
import { mailtoHref, safeWebUrl, telHref } from '../src/domain/links';

describe('safeWebUrl', () => {
  it('admite http y https', () => {
    expect(safeWebUrl('https://example.com')).toBe('https://example.com/');
    expect(safeWebUrl('http://example.com/a')).toBe('http://example.com/a');
  });

  it.each(['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,x', 'file:///c:/x', '//evil.com', 'x', ''])(
    'rechaza %j',
    (value) => expect(safeWebUrl(value)).toBeNull(),
  );
});

describe('mailtoHref', () => {
  it('crea el enlace para un email válido', () => {
    expect(mailtoHref(' info@panadería.es ')).toBe('mailto:info@panadería.es');
  });

  it.each(['a@b.com?bcc=x@y.com', 'a@b.com&body=x', 'a@b.com%0Abcc:x@y.com', 'a@b.com, x@y.com', 'nada', null])(
    'rechaza %j',
    (value) => expect(mailtoHref(value)).toBeNull(),
  );
});

describe('telHref', () => {
  it('compacta el número y usa el primero si hay varios', () => {
    expect(telHref('+34 (91) 000-00-00; +34 600 000 000')).toBe('tel:+34910000000');
  });

  it.each(['llámanos', '12', 'javascript:1', '', null])('rechaza %j', (value) => expect(telHref(value)).toBeNull());
});
