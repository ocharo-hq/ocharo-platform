import { flushPromises } from '@vue/test-utils';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { confirmation, resolveConfirmation } from '@/application/common/hooks/UseFeedback';

import { Operator, Org, type DeskAnswer } from './helpers/DeskShell';
import {
  designSurface,
  draftSurface,
  productSurface,
  refuseStorage,
  SavedRecords,
  storedVersions,
  wordNumber,
  wordsOf,
  type KeptSurface,
} from './helpers/KeptWork';
import { openReloadedPage } from './helpers/ReloadedPage';

const Somebody = '55555555-5555-4555-8555-555555555555';
const persons = [Operator, Somebody];
const signedIn = (sub: string) => ({
  isAuthenticated: true,
  person: { sub, name: 'Operator', email: 'operator@example.test' },
  organization: { id: Org, role: 'owner' },
  permissions: ['desk:edit', 'desk:approve'],
  csrfToken: 'token',
  expiresAt: '2027-11-07T00:00:00Z',
});
/** What a step may be; a failing walk names the ones it took. */
type Step =
  | 'type'
  | 'save'
  | 'save over'
  | 'give up'
  | 'restore'
  | 'discard'
  | 'end'
  | 'operator'
  | 'somebody'
  | 'saved elsewhere'
  | 'storage refuses'
  | 'storage takes';

/** Drives one page through its steps and holds, after each, that no typed word is gone without a word about it. */
class Walk {
  readonly server = new SavedRecords();
  private desk: Awaited<ReturnType<KeptSurface['open']>> | undefined;
  private person: string | null = null;
  private words = 0;
  private endRefusal: (() => void) | undefined;
  /** Who typed each word, until it is given up or said to be lost. */
  private readonly followed = new Map<string, string>();
  readonly steps: string[] = [];

  constructor(private readonly surface: KeptSurface) {
    this.server.records.set(surface.record, [wordNumber(0)]);
  }
  private readonly answer: DeskAnswer = ({ path }) =>
    path === '/api/identity/session' ? Response.json({ data: this.session }) : undefined;
  private session: object = { isAuthenticated: false };

  private kept = (person: string) => storedVersions(persons).filter((version) => version.person === person);
  private screen = () => (this.desk ? this.surface.read(this.desk) : '');
  private buttons = (label: string) =>
    this.desk?.wrapper.findAll('button').filter((item) => item.text() === label) ?? [];
  /** The words on screen that no revision holds. */
  private unsaved = () => wordsOf(this.screen()).filter((word) => !wordsOf(this.server.all().join(' ')).includes(word));

  /** Which steps make sense now. */
  possible(): Step[] {
    const around: Step[] = ['saved elsewhere', this.endRefusal ? 'storage takes' : 'storage refuses'];
    if (!this.person) return ['operator', 'operator', 'somebody', ...around];
    const own: Step[] = ['save', 'save over', 'give up', 'restore', 'restore', 'discard', 'end', 'end', 'end'];
    return ['type', 'type', 'type', ...own, ...around];
  }
  async take(step: Step): Promise<void> {
    this.steps.push(step);
    switch (step) {
      case 'operator':
        return this.signIn(Operator);
      case 'somebody':
        return this.signIn(Somebody);
      case 'saved elsewhere':
        return this.server.saveElsewhere(this.surface.record, wordNumber((this.words += 1)));
      case 'storage refuses':
        this.endRefusal = refuseStorage();
        return;
      case 'storage takes':
        return this.takeStorage();
      case 'type': {
        const word = wordNumber((this.words += 1));
        this.followed.set(word, this.person!);
        return this.surface.type(this.desk!, `${this.screen()} ${word}`);
      }
      case 'save':
        return this.save(false);
      case 'save over':
        return this.save(true);
      case 'give up':
        return this.giveUp(() => this.surface.giveUp(this.desk!));
      case 'restore':
        await this.buttons(this.surface.restoreLabel).at(-1)?.trigger('click');
        await flushPromises();
        if (this.endRefusal) resolveConfirmation(false);
        return void (await flushPromises());
      case 'discard':
        return this.giveUp(async () => {
          await this.buttons(this.surface.discardLabel)[0]?.trigger('click');
          await flushPromises();
        });
      case 'end':
        return this.end();
    }
  }
  takeStorage(): void {
    this.endRefusal?.();
    this.endRefusal = undefined;
  }
  private async signIn(person: string): Promise<void> {
    this.person = person;
    this.session = signedIn('session');
    this.desk = await this.surface.open(this.answer, this.server, person);
  }
  /** Runs an answer the person gives; the words it takes away are theirs to lose. */
  private async giveUp(answer: () => Promise<void>): Promise<void> {
    await answer();
    for (const word of this.missing()) this.followed.delete(word);
  }
  /** Saves; a page that asks about a newer revision is told yes or no, and a design goes on as a copy. */
  private async save(isOver: boolean): Promise<void> {
    const before = this.server.all().length;
    const typed = this.unsaved();
    await this.surface.save(this.desk!);
    if (confirmation.value) {
      const newest = `revision ${this.server.revisionOf(this.surface.record)}?`;
      expect(confirmation.value.message, this.trail()).toContain(newest);
      this.hold('while the page asks,');
      resolveConfirmation(isOver);
      await flushPromises();
      expect(confirmation.value, this.trail()).toBeNull();
      expect(this.server.all().length, this.trail()).toBe(before + (isOver ? 1 : 0));
      // What a yes writes over is agreed to; a no leaves every word on screen.
      if (isOver) this.server.reverted.length = 0;
      else
        expect(
          typed.filter((word) => !this.unsaved().includes(word)),
          this.trail(),
        ).toEqual([]);
      return;
    }
    if (!typed.length || this.server.all().length > before) return;
    this.hold('after a refused save');
    await this.giveUp(() => this.surface.giveUp(this.desk!));
  }
  /** Ends the session as another window's sign-out is noticed, and checks what the sign-in page says of it. */
  private async end(): Promise<void> {
    const unsaved = this.unsaved();
    const shown = wordsOf(this.screen());
    this.session = { isAuthenticated: false };
    window.dispatchEvent(new Event('focus'));
    await flushPromises();
    expect(this.desk!.access.invalidated.value, this.trail()).toBe(true);
    const { state } = window.history;
    this.close();
    window.history.replaceState(state, '');
    const page = await openReloadedPage(this.session);
    page.close();
    const holds = (word: string) => this.kept(this.person!).some(({ text }) => wordsOf(text).includes(word));
    const held = unsaved.filter(holds);
    const said = !page.line
      ? 'nothing'
      : page.line.includes('no room')
        ? 'partly'
        : page.line.includes('kept in this tab')
          ? 'kept'
          : 'lost';
    // A restored design is a new one: unsaved, though every word of it may stand in a saved design.
    const isTrue = !unsaved.length
      ? said === 'kept' && shown.every(holds)
        ? said
        : 'nothing'
      : held.length === unsaved.length
        ? 'kept'
        : held.length
          ? 'partly'
          : 'lost';
    expect(said, `what the page says, ${this.trail()}`).toBe(isTrue);
    for (const word of unsaved) if (!held.includes(word)) this.followed.delete(word);
    this.person = null;
  }
  close(): void {
    this.desk?.close();
    this.desk = undefined;
  }
  /** The followed words that are neither saved, nor on screen, nor kept for whoever typed them. */
  private missing(): string[] {
    const saved = wordsOf(this.server.all().join(' '));
    return [...this.followed].flatMap(([word, person]) =>
      saved.includes(word) ||
      (this.person === person && wordsOf(this.screen()).includes(word)) ||
      this.kept(person).some(({ text }) => wordsOf(text).includes(word))
        ? []
        : [word],
    );
  }
  private trail = () => `steps: ${this.steps.join(', ')}`;
  hold(when = ''): void {
    expect(this.missing(), `${when} ${this.trail()}`).toEqual([]);
    expect(this.server.reverted, this.trail()).toEqual([]);
    if (!this.desk) return;
    const own = this.kept(this.person!).length;
    const offers = this.buttons(this.surface.restoreLabel).length;
    // One version at most is the text on screen; every other one is offered.
    expect(offers, `offers, ${this.trail()}`).toBeGreaterThanOrEqual(own - 1);
    expect(offers, `offers, ${this.trail()}`).toBeLessThanOrEqual(own);
    const html = this.desk.wrapper.html() + this.screen();
    for (const [word, person] of this.followed)
      if (person !== this.person && !wordsOf(this.server.all().join(' ')).includes(word))
        expect(html, `another person's text, ${this.trail()}`).not.toContain(word);
  }
  /** Signs the person in at last and brings every version back on screen, each in its turn. */
  async finish(person: string): Promise<void> {
    this.takeStorage();
    if (this.person && this.person !== person) await this.take('end');
    if (!this.person) await this.signIn(person);
    const waiting = this.kept(person).map(({ text }) => wordsOf(text));
    const seen = [wordsOf(this.screen())];
    for (let turn = 0; turn < waiting.length; turn += 1) {
      await this.take('restore');
      this.hold('while each version is brought back,');
      seen.push(wordsOf(this.screen()));
    }
    for (const words of waiting)
      expect(
        seen.some((shown) => words.every((word) => shown.includes(word))),
        `${words.join()} on screen, ${this.trail()}`,
      ).toBe(true);
    await this.take('end');
    this.hold('after the last sign-out,');
  }
}

/** Repeatable choices: the same seed walks the same way. */
function chooser(seed: number): <T>(from: readonly T[]) => T {
  let state = seed;
  return (from) => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return from[Math.floor((state / 2_147_483_648) * from.length)]!;
  };
}

let walk: Walk | undefined;
beforeAll(async () => {
  await import('@/presentation/design/pages/DesignEditorPage.vue');
}, 60_000);
beforeEach(() => sessionStorage.clear());
afterEach(() => {
  resolveConfirmation(false);
  walk?.takeStorage();
  walk?.close();
  walk = undefined;
  vi.unstubAllGlobals();
  window.history.replaceState(null, '', '/');
});

const surfaces = { 'a draft': draftSurface, products: productSurface, 'a design': designSurface };
describe.each(Object.entries(surfaces))('what is typed over %s', (_name, surface) => {
  it.each([
    'operator, type, end, operator, type, end',
    'operator, type, end, somebody, type, end, operator, type, end, somebody, end',
    'operator, type, end, saved elsewhere, operator, restore, save',
    'operator, type, end, operator, type, saved elsewhere, restore, restore, save, end',
    'operator, type, end, operator, restore, type, storage refuses, end, storage takes',
    'operator, type, end, operator, storage refuses, type, end, storage takes',
    'operator, type, end, operator, storage refuses, type, restore, end, storage takes',
    'operator, type, end, operator, restore, storage refuses, end, storage takes, operator, restore, save',
    'operator, type, end, operator, type, end, operator, discard, end',
    'operator, type, end, operator, type, end, operator, type, end, operator, restore, save, restore, save over, restore, save over',
    'operator, type, end, operator, type, end, saved elsewhere, operator, restore, save, end, operator, restore, save over',
    'operator, type, saved elsewhere, save, save over, type, save',
  ])('is on screen, offered or saved: %s', async (steps) => {
    walk = new Walk(surface);
    for (const step of steps.split(', ') as Step[]) {
      await walk.take(step);
      walk.hold();
    }
    await walk.finish(Operator);
  });

  it.each([1, 2, 3, 4, 5, 6, 7, 8])('is on screen, offered or saved on any walk (%i)', async (seed) => {
    walk = new Walk(surface);
    const choose = chooser(seed * 7919);
    await walk.take('operator');
    for (let step = 0; step < 16; step += 1) {
      await walk.take(choose(walk.possible()));
      walk.hold();
    }
    for (const person of persons) await walk.finish(person);
  });
});
