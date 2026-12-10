import { createLucideIcon } from 'lucide-vue-next';

function regionIcon(name: string, nodes: Parameters<typeof createLucideIcon>[1]) {
  return createLucideIcon(
    name,
    nodes.map(([tag, attributes]) => [tag, { 'stroke-width': '1.8', ...attributes }]),
  );
}

/** The Ocharo region glyphs, drawn on the same grid as the event kind icons. */
export const eventRegionIcons = {
  national: regionIcon('UzbekDoppi', [
    [
      'path',
      {
        key: 'cap',
        d: 'M3.1 17.2 4.2 9.65C4.65 6.65 7.35 5.1 12 5.1s7.35 1.55 7.8 4.55l1.1 7.55q.25 1.6-1.32 1.9c-5.05.85-10.11.85-15.16 0q-1.57-.3-1.32-1.9Z',
      },
    ],
    ['path', { key: 'crown', d: 'M4.35 9.25h15.3' }],
    [
      'path',
      {
        key: 'paisley',
        d: 'M8.1 13.15c.95-1.25 2.67-1.63 4.35-.6 1.47.9 2.42.97 3.76.12-.34 2.07-2.66 3.58-5.08 3.58-2.85 0-4.06-1.76-3.03-3.1Z',
      },
    ],
  ]),
  'central-asia': regionIcon('CentralAsianYurt', [
    [
      'path',
      {
        key: 'frame',
        d: 'M2.9 17.7v-5.8c0-1.06.53-1.82 1.35-2.47l5.45-4.3a3.7 3.7 0 0 1 4.6 0l5.45 4.3c.82.65 1.35 1.41 1.35 2.47v5.8c0 1.5-4.08 2.72-9.1 2.72s-9.1-1.22-9.1-2.72Z',
      },
    ],
    ['path', { key: 'roof', d: 'M3 11.4c2.5 1.14 5.48 1.67 9 1.67s6.5-.53 9-1.67M9.75 5.12q2.25 1.8 4.5 0' }],
    [
      'path',
      {
        key: 'door',
        fill: 'currentColor',
        stroke: 'none',
        d: 'M10.2 20.25v-4.02c0-.52.42-.95.95-.95h1.7c.53 0 .95.43.95.95v4.02Z',
      },
    ],
  ]),
  international: regionIcon('InternationalGlobe', [
    ['circle', { key: 'outline', cx: '12', cy: '12', r: '9' }],
    ['ellipse', { key: 'meridian', cx: '12', cy: '12', rx: '3.65', ry: '9' }],
    ['path', { key: 'equator', d: 'M3 12h18' }],
  ]),
} as const;
