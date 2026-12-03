import { describe, it, expect } from 'vitest';
import {
  FORM_A_COORDINATES,
  FORM_B_COORDINATES,
  type FormTemplate,
} from './dldCoordinates.data.js';

function assertValidTemplate(template: FormTemplate) {
  expect(template.templateFileName).toMatch(/\.pdf$/);
  const entries = Object.entries(template.fields);
  expect(entries.length).toBeGreaterThan(0);

  for (const [fieldName, coord] of entries) {
    expect(coord.x, `${fieldName}.x`).toBeGreaterThanOrEqual(0);
    expect(coord.x, `${fieldName}.x`).toBeLessThanOrEqual(612);
    expect(coord.y, `${fieldName}.y`).toBeGreaterThanOrEqual(0);
    expect(coord.y, `${fieldName}.y`).toBeLessThanOrEqual(842);
    expect(coord.size, `${fieldName}.size`).toBeGreaterThanOrEqual(6);
    expect(coord.size, `${fieldName}.size`).toBeLessThanOrEqual(24);
    expect(coord.page, `${fieldName}.page`).toBeGreaterThanOrEqual(1);
    if (coord.maxWidth !== undefined) {
      expect(coord.maxWidth, `${fieldName}.maxWidth`).toBeGreaterThan(0);
    }
  }
}

describe('dldCoordinates.data.ts', () => {
  it('defines valid A4/Letter bounds for RERA Form A coordinates', () => {
    assertValidTemplate(FORM_A_COORDINATES);
  });

  it('defines valid A4/Letter bounds for RERA Form B coordinates', () => {
    assertValidTemplate(FORM_B_COORDINATES);
  });
});
