import { describe, expect, it } from 'vitest';
import { VIEWPORT_OPTIONS, useUiStore } from './uiStore';

describe('uiStore', () => {
  it('has the MVP default UI state', () => {
    const s = useUiStore.getState();
    expect(s.compareMode).toBe(false);
    expect(s.showMarks).toBe(true);
    expect(s.previewMode).toBe(false);
    expect(s.viewportWidth).toBe(1440);
    expect(VIEWPORT_OPTIONS).toEqual([1440, 1280, 600]);
  });

  it('toggles and sets every field', () => {
    const s = useUiStore.getState();
    s.toggleCompareMode();
    s.toggleMarks();
    s.togglePreviewMode();
    s.setViewportWidth(600);
    const next = useUiStore.getState();
    expect(next.compareMode).toBe(true);
    expect(next.showMarks).toBe(false);
    expect(next.previewMode).toBe(true);
    expect(next.viewportWidth).toBe(600);

    next.setCompareMode(false);
    next.setShowMarks(true);
    next.setPreviewMode(false);
    next.setViewportWidth(1280);
    const reset = useUiStore.getState();
    expect(reset.compareMode).toBe(false);
    expect(reset.showMarks).toBe(true);
    expect(reset.previewMode).toBe(false);
    expect(reset.viewportWidth).toBe(1280);
  });
});
