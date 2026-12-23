import { DOMWrapper, flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { afterEach, vi } from 'vitest';
import type { Component } from 'vue';
import { queryPlugin } from '@wod-sdk-beta/fe/query';
import { RouterHistoryMode } from '@wod-sdk-beta/fe/router';

import { feedbackBus } from '../../src/application/common/UseFeedback';
import AppRoot from '../../src/bootstrap/AppRoot.vue';
import { createTrendsQueryClient } from '../../src/bootstrap/TrendsQueryClient';
import { createTrendsRouter } from '../../src/bootstrap/TrendsRouter';

const mounted: VueWrapper[] = [];
const subscriptions: (() => void)[] = [];

afterEach(() => {
  for (const wrapper of mounted.splice(0)) wrapper.unmount();
  for (const unsubscribe of subscriptions.splice(0)) unsubscribe();
  document.body.innerHTML = '';
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Waits for lazy pages and every pending request. */
export async function settle(): Promise<void> {
  await flushPromises();
  await vi.dynamicImportSettled();
  await flushPromises();
}

/** Mounts the whole app at `path`, as `main.ts` composes it, over the stubbed server. */
export async function mountTrends(path = '/', stubs: Record<string, Component> = {}) {
  const router = createTrendsRouter({ history: RouterHistoryMode.Memory });
  const toasts: string[] = [];
  subscriptions.push(feedbackBus.subscribe((notice) => toasts.push(String(notice.title))));
  const wrapper = mount(AppRoot, {
    attachTo: document.body,
    global: { plugins: [router, queryPlugin(createTrendsQueryClient())], stubs },
  });
  mounted.push(wrapper);
  await router.replace(path);
  await router.isReady();
  await settle();
  return { wrapper, router, toasts };
}

/** The open page's text, dialogs included. */
export function pageText(): string {
  return document.body.textContent ?? '';
}

/** The first button or link reading `label`; dialogs and menus included. */
export function control(label: string): HTMLElement {
  const found = [...document.body.querySelectorAll<HTMLElement>('button, a, [role="menuitem"]')].find(
    (element) => element.textContent?.trim() === label || element.getAttribute('aria-label') === label,
  );
  if (!found) throw new Error(`No control reads "${label}".`);
  return found;
}

export async function press(label: string): Promise<void> {
  control(label).click();
  await settle();
}

/** Opens a picker and takes the option reading `label`. */
export async function choose(trigger: Element, label: string): Promise<void> {
  (trigger as HTMLElement).click();
  await settle();
  const option = [...document.body.querySelectorAll<HTMLElement>('[role="option"]')].find(
    (element) => element.textContent?.trim() === label,
  );
  if (!option) throw new Error(`No option reads "${label}".`);
  option.click();
  await settle();
}

/** One review card and its controls. */
export function card(id: string) {
  const element = document.body.querySelector<HTMLElement>(`[data-video-id="${id}"]`);
  if (!element) throw new Error(`No card for ${id}.`);
  const root = new DOMWrapper(element);
  const note = () => element.querySelector<HTMLTextAreaElement>('textarea')!;
  const status = () => element.querySelector<HTMLElement>('[data-review-status]')!;
  const save = () => element.querySelector<HTMLButtonElement>('button[type="submit"]')!;
  return {
    element,
    text: () => root.text(),
    note,
    status,
    save,
    async type(text: string) {
      await new DOMWrapper(note()).setValue(text);
      await settle();
    },
    async choose(label: string) {
      await choose(status(), label);
    },
    async submit() {
      save().focus();
      save().click();
      await settle();
    },
  };
}

/** The ids of the cards on screen, in order. */
export function shownCards(): string[] {
  return [...document.body.querySelectorAll<HTMLElement>('[data-video-id]')].map((element) => element.dataset.videoId!);
}

export function input(label: RegExp): DOMWrapper<HTMLInputElement> {
  const found = [...document.body.querySelectorAll('label')].find((element) => label.test(element.textContent ?? ''));
  return new DOMWrapper(found!.querySelector('input')!);
}
