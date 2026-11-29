import { afterNextRender, computed, signal } from '@angular/core';

const PRESETS = [
  { name: 'Green', color: '#27b515' },
  { name: 'Blue', color: '#16478f' },
  { name: 'Black', color: '#131519' },
  { name: 'White', color: '#ffffff' },
] as const;
const hexColor = /^#[\da-f]{6}$/i;

export function createJsonBackground(storageKey: string) {
  const color = signal<string>(PRESETS[0].color);
  const light = computed(() => {
    const linear = (offset: number) => {
      const channel = Number.parseInt(color().slice(offset, offset + 2), 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5) >= 0.179;
  });

  afterNextRender(() => {
    try {
      const stored = localStorage.getItem(storageKey);
      if (stored && hexColor.test(stored)) color.set(stored.toLowerCase());
    } catch { /* Storage is optional. */ }
  });

  function choose(value: string): void {
    if (!hexColor.test(value)) return;
    const selected = value.toLowerCase();
    color.set(selected);
    try { localStorage.setItem(storageKey, selected); } catch { /* Keep the selection for this visit. */ }
  }

  return { presets: PRESETS, color: color.asReadonly(), light, choose };
}
