import type { HtmlTagDescriptor } from 'vite';

export function publicSiteUrl(value: string | undefined): string | undefined;
export function pageMetadata(editor: boolean, siteUrl?: string): HtmlTagDescriptor[];
