import { common } from './common';
import { editor } from './editor';
import { events } from './events';
import { handbook } from './handbook';
import { server } from './server';
import { ui } from './ui';

/** All English texts (the source language). Areas are split into files so they can be edited independently. */
export const en = { ...common, ...ui, ...events, ...server, ...handbook, ...editor };
export type Dict = typeof en;
export type Key = keyof Dict;
