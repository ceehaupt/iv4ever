import type { Dict } from '../en';
import type { Translation } from '../types';
import { common } from './common';
import { editor } from './editor';
import { events } from './events';
import { handbook } from './handbook';
import { server } from './server';
import { ui } from './ui';

export const de: Translation<Dict> = { ...common, ...ui, ...events, ...server, ...handbook, ...editor };
