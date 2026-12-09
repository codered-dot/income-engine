import type { Report } from '@agentready/core';

/** A stable 16-character share id for one audit result. */
export async function reportHash(report: Pick<Report, 'finalUrl' | 'fetchedAt'>): Promise<string> {
  const input = new TextEncoder().encode(`${report.finalUrl}\n${report.fetchedAt}`);
  const digest = await crypto.subtle.digest('SHA-256', input);
  return [...new Uint8Array(digest)]
    .slice(0, 8)
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export function shareLinks(url: string, text: string): { x: string; linkedin: string } {
  const encodedUrl = encodeURIComponent(url);
  const encodedText = encodeURIComponent(text);
  return {
    x: `https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`,
    linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`,
  };
}
