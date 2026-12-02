import { describe, it, expect, vi, afterEach } from 'vitest';
import { truncate, padAnsi, renderDashboard } from './lindaTerminal.render.js';
import * as stateMod from './lindaTerminal.state.js';

describe('lindaTerminal.render — TUI Layout & ANSI Helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('truncate shortens strings exceeding maxLen with ellipsis', () => {
    expect(truncate('Hello', 10)).toBe('Hello');
    expect(truncate('Hello World!', 6)).toBe('Hello…');
  });

  it('padAnsi pads based on visible character length ignoring ANSI escape codes', () => {
    const colored = '\x1b[32mOK\x1b[0m';
    const padded = padAnsi(colored, 6);
    expect(padded).toBe(`${colored}    `);
    expect(padAnsi(colored, 2)).toBe(colored);
  });

  it('renderDashboard writes clean output at both 80-col and 140-col terminal widths', () => {
    const writes: string[] = [];
    vi.spyOn(stateMod, 'rawStdoutWrite').mockImplementation((chunk: string) => {
      writes.push(chunk);
    });

    const origCols = process.stdout.columns;
    try {
      Object.defineProperty(process.stdout, 'columns', { value: 80, configurable: true });
      renderDashboard();
      expect(writes.length).toBeGreaterThan(0);

      writes.length = 0;
      Object.defineProperty(process.stdout, 'columns', { value: 140, configurable: true });
      renderDashboard();
      expect(writes.length).toBeGreaterThan(0);
    } finally {
      Object.defineProperty(process.stdout, 'columns', { value: origCols, configurable: true });
    }
  });
});
