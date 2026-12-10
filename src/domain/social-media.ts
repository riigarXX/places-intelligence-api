import type { SocialMedia } from './business.js';

const SOCIAL_DOMAINS: Record<keyof SocialMedia, string[]> = {
  facebook: ['facebook.com', 'fb.com', 'fb.me'],
  instagram: ['instagram.com'],
  twitter: ['twitter.com', 'x.com'],
  tiktok: ['tiktok.com'],
  youtube: ['youtube.com', 'youtu.be'],
  linkedin: ['linkedin.com'],
};

/** Red social a la que pertenece una URL; `null` si es cualquier otra web. */
export function socialNetworkOf(url: string): keyof SocialMedia | null {
  const hostname = /^https?:\/\/([^/?#:]+)/i.exec(url)?.[1]?.toLowerCase();
  if (!hostname) return null;
  const match = Object.entries(SOCIAL_DOMAINS).find(([, domains]) =>
    domains.some((domain) => hostname === domain || hostname.endsWith(`.${domain}`)),
  );
  return (match?.[0] as keyof SocialMedia | undefined) ?? null;
}

/** Reúne las URL por red; `null` si ninguna pertenece a una red social. */
export function toSocialMedia(urls: string[]): SocialMedia | null {
  const profile = (network: keyof SocialMedia) => urls.find((url) => socialNetworkOf(url) === network) ?? null;
  const socialMedia: SocialMedia = {
    facebook: profile('facebook'),
    instagram: profile('instagram'),
    twitter: profile('twitter'),
    tiktok: profile('tiktok'),
    youtube: profile('youtube'),
    linkedin: profile('linkedin'),
  };
  return Object.values(socialMedia).some(Boolean) ? socialMedia : null;
}
