import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  googleIcon,
  logoIcon,
  shapePaint,
  timerIcon,
  type IconData,
} from './icons.ts';
import { serviceIcon, serviceIcons } from './services.ts';

describe('icons', () => {
  const icons: Record<string, IconData> = {
    logoIcon,
    googleIcon,
    timerIcon,
    ...serviceIcons,
  };
  // Every circle fits inside its view box, so neither client clips it.
  for (const [name, { viewBox, strokeWidth, shapes }] of Object.entries(
    icons,
  )) {
    it(`${name} stays inside its view box`, () => {
      for (const shape of shapes) {
        if (shape.kind !== 'circle') continue;
        const reach = shape.r + (shape.fill ? 0 : (strokeWidth ?? 0) / 2);
        assert.ok(shape.cx - reach >= 0 && shape.cx + reach <= viewBox.width);
        assert.ok(shape.cy - reach >= 0 && shape.cy + reach <= viewBox.height);
      }
    });
  }

  it('has a logo for every planned service', () => {
    assert.deepEqual(Object.keys(serviceIcons).sort(), [
      'github',
      'gmail',
      'telegram',
      'timer',
      'todoist',
    ]);
  });
});

describe('shapePaint', () => {
  const circle = { kind: 'circle', cx: 1, cy: 1, r: 1 } as const;

  it('strokes a plain shape in the ink', () => {
    assert.deepEqual(shapePaint(circle, 'ink'), {
      fill: 'none',
      stroke: 'ink',
    });
  });

  it('paints a filled shape in the ink', () => {
    assert.deepEqual(shapePaint({ ...circle, fill: true }, 'ink'), {
      fill: 'ink',
      stroke: 'none',
    });
  });

  it('keeps a brand colour', () => {
    assert.deepEqual(shapePaint({ ...circle, fill: '#4285F4' }, 'ink'), {
      fill: '#4285F4',
      stroke: 'none',
    });
  });
});

describe('serviceIcon', () => {
  it('finds a provider', () => {
    assert.equal(serviceIcon('github'), serviceIcons.github);
  });

  it('has none for an unknown or inherited id', () => {
    assert.equal(serviceIcon('discord'), undefined);
    assert.equal(serviceIcon('constructor'), undefined);
  });
});
