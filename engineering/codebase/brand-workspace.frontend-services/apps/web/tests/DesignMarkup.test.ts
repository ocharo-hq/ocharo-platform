import { describe, expect, it } from 'vitest';

const components = import.meta.glob<string>('../src/presentation/design/**/*.vue', {
  eager: true,
  query: '?raw',
  import: 'default',
});
const sources = import.meta.glob<string>('../src/{application,integration,domain,presentation}/design/**/*.{ts,vue}', {
  eager: true,
  query: '?raw',
  import: 'default',
});
const named = (name: string) => Object.entries(components).find(([file]) => file.endsWith(`/${name}.vue`))![1];

describe('the markup of the designers', () => {
  it('gives every button a type, so none sends a form by accident', () => {
    const untyped = Object.entries(components).flatMap(([file, source]) =>
      [...source.matchAll(/<button\b[^>]*?>/gs)]
        .filter(([tag]) => !/\stype="(button|submit)"/.test(tag))
        .map(([tag]) => `${file}: ${tag.slice(0, 80)}`),
    );
    expect(untyped).toEqual([]);
  });

  it('leaves the one <main> of the page to the app', () => {
    for (const [file, source] of Object.entries(components)) expect(source, file).not.toMatch(/<main\b/);
  });

  it('gives a finger 44 px at the corner handle, whose look stays 12 px', () => {
    const style = named('DesignCanvas');
    const [, touch] = /@media \(any-pointer: coarse\) \{\s*\.design-resize::after \{([^}]*)\}/.exec(style)!;
    const [top, right, bottom, left] = /inset: (.*);/
      .exec(touch!)![1]!
      .split(' ')
      .map((side) => -parseFloat(side));
    const [, look] = /\n\.design-resize \{([^}]*)\}/.exec(style)!;
    expect(look).toContain('width: 12px');
    // The area grows from inside the 2 px border.
    expect([12 - 4 + left! + right!, 12 - 4 + top! + bottom!]).toEqual([44, 44]);
  });
});

it('loads the three shipped catalogues on demand, never with the editor', () => {
  for (const [file, source] of Object.entries(sources))
    expect(source, file).not.toMatch(/^import .*templates\/catalogue-\w+\.json'/m);
});
