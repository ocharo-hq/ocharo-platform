import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { vi } from 'vitest';
import { defineComponent, ref, type Ref } from 'vue';
import { AuthStatus, type BffUser } from '@wod-sdk-beta/fe/auth';
import { ResultExtensions } from '@wod-sdk-beta/fe/foundation/results';

import { feedbackBus } from '@/application/common/hooks/UseFeedback';
import { forgetSavedFilters } from '@/application/events/SavedFiltersStore';
import type { AddressFilterQuery } from '@/application/events/hooks/UseAddressFilters';
import { savedFiltersDelay, useSavedFilters } from '@/application/events/hooks/UseSavedFilters';
import { identityBridge, identityStrategy } from '@/integration/common/IdentitySession';

import { eventsRouter } from './EventsRouter';
import { savedSet, type SavedSet } from './EventsServer';

const ORG = '11111111-1111-4111-8111-111111111111';
const at = '2026-11-22T09:30:00Z';
export type Person = 'anna' | 'boris';

/** One choice made at this tab, named by its cities. */
interface Made {
  readonly person: Person;
  readonly cities: string;
  readonly step: number;
  /** Whether it was made after a read failed, in a tab that had never read the stored set. */
  isBlind: boolean;
  /** Whether it was made while the tab's first read was still out, so it is a change to the stored set. */
  isEarly: boolean;
  /** Whether "Clear all" was pressed by then, so its whole set is meant. */
  readonly isWhole: boolean;
  isStored: boolean;
  isTold: boolean;
}
/** What a person's row holds, who wrote it, in which step the set was chosen and in which tab. */
interface Row {
  readonly filters: SavedSet;
  readonly revision: number;
  readonly from: 'here' | 'elsewhere';
  readonly step: number;
  /** The tab that wrote it; a set saved elsewhere names none. */
  readonly tab?: number;
}
/** One save as the server received it. */
interface Save {
  readonly cities: string;
  readonly expectedRevision: number | undefined;
  readonly status: number;
}

const textOf = (cities: unknown) => [...((cities as readonly string[] | undefined) ?? [])].sort().join();
const userOf = (sub: Person): BffUser => ({
  person: { sub, name: sub, picture: null, email: null, phoneNumber: null },
  organization: { id: ORG, name: 'Ocharo Atelier', slug: null, role: 'editor' },
  permissions: ['events:read'],
  expiresAt: null,
});

/** One tab with its page, its server and its person's other devices; a rule broken on the way lands in `broken`. */
export class SavedFiltersWorld {
  /** Whose session the browser holds. */
  session: Person | null = 'anna';
  /** Who last signed in at the tab, as the tab knows it. */
  atTab: Person = 'anna';
  refuses: 'nothing' | 'saves' | 'everything' = 'nothing';
  /** Whether the next save is stored and its answer then lost. */
  loses = false;
  /** Whether every save is, until the outage is over. */
  losesAll = false;
  /** Whether the session was renewed in another tab, so this one's antiforgery token is refused. */
  isRenewed = false;
  step = 0;
  readonly rows = new Map<Person, Row>();
  readonly saves: Save[] = [];
  readonly broken: string[] = [];
  /** What the person was told, in order. */
  readonly told: string[] = [];
  private made: Made[] = [];
  private count = 0;
  /** The newest set the tab knows as stored or sent: what the server last answered, or a save it never heard of. */
  private answered = '';
  private tab = 1;
  /** Whether the tab has had an answer that holds the stored set, and whether a read failed before that. */
  private knows = false;
  private readFailed = false;
  private clearedEarly = false;
  /** The reads waiting for their answer; null while each is answered at once. */
  private heldReads: ((isRefused: boolean) => void)[] | null = null;
  /** Whether the page shows the filters of its own address, on which nothing has been chosen yet. */
  private isLinked = false;
  private page: VueWrapper | null = null;
  private filters: Ref<AddressFilterQuery> = ref({});
  private controls: ReturnType<typeof useSavedFilters> | undefined;
  private stopSession = () => {};

  /** The cities the page shows chosen. */
  get shown(): string {
    return textOf(this.filters.value.cities);
  }
  /** The cities stored for the tab's person. */
  get stored(): string {
    return textOf(this.rows.get(this.atTab)?.filters.cities);
  }
  /** The newest choice made here that the server does not hold and nobody was told about. */
  get unsaved(): Made | undefined {
    const newest = this.made.at(-1);
    return newest && !newest.isStored && !newest.isTold && newest.cities !== this.stored ? newest : undefined;
  }

  async start(): Promise<void> {
    window.sessionStorage.clear();
    forgetSavedFilters();
    vi.stubGlobal('fetch', async (_: unknown, init?: RequestInit) => {
      if (init?.method === 'PUT') return this.write(init);
      const held = this.heldReads;
      return this.read(held ? await new Promise<boolean>((answer) => held.push(answer)) : false);
    });
    vi.spyOn(feedbackBus, 'notify').mockImplementation(({ title }) => {
      this.told.push(String(title));
      const newest = this.made.at(-1);
      if (newest) newest.isTold = true;
      return '';
    });
    this.stopSession = identityStrategy.connect!({
      revalidate: async () => {
        this.tellSession();
        return ResultExtensions.ok(this.session && userOf(this.session));
      },
      getSession: identityBridge.getSession,
      subscribe: identityBridge.subscribeSession,
    });
    this.tellSession();
    await this.openPage();
  }
  stop(): void {
    this.page?.unmount();
    this.page = null;
    this.stopSession();
    identityBridge.publishSession({ status: AuthStatus.Anonymous, user: null });
  }

  /** The tab reads its session, as it does on a hint of another tab, a focus or a refusal. */
  private tellSession(): void {
    this.isRenewed = false;
    identityBridge.publishSession(
      this.session
        ? { status: AuthStatus.Authenticated, user: userOf(this.session) }
        : { status: AuthStatus.Anonymous, user: null },
    );
  }

  private read(isRefused: boolean): Response {
    const refusal = isRefused ? this.problem(500) : this.refusal(false);
    if (!refusal) return this.row();
    if (!this.knows) {
      this.readFailed = true;
      // What waited for this read is kept back, as a choice made after it is.
      for (const made of this.made) if (made.isEarly && !made.isStored) [made.isEarly, made.isBlind] = [false, true];
    }
    return refusal;
  }
  private write(init: RequestInit): Response {
    const body = JSON.parse(String(init.body)) as { filters: SavedSet; expectedRevision?: number };
    const cities = textOf(body.filters.cities);
    const stale = (body.expectedRevision ?? this.revision) !== this.revision;
    const refusal = this.refusal(true) ?? (stale ? this.problem(409) : null);
    this.saves.push({ cities, expectedRevision: body.expectedRevision, status: refusal?.status ?? 200 });
    if (refusal) return refusal;
    this.store(body.filters);
    if (!this.loses && !this.losesAll) return this.row();
    this.loses = false;
    this.answered = cities;
    throw new TypeError('Failed to fetch');
  }
  private problem = (status: number, code = 'Refused') => Response.json({ title: code, status, code }, { status });
  private refusal(isSave: boolean): Response | null {
    if (!this.session) return this.problem(401);
    if (isSave && this.isRenewed) return this.problem(400, 'AntiforgeryValidationFailed');
    return this.refuses === 'everything' || (isSave && this.refuses === 'saves') ? this.problem(500) : null;
  }
  private get revision(): number {
    return (this.session && this.rows.get(this.session)?.revision) || 0;
  }
  private row(): Response {
    const row = this.rows.get(this.session!);
    this.answered = textOf(row?.filters.cities);
    this.knows = true;
    return Response.json({ data: row ? { filters: row.filters, updatedAtUtc: at } : null, revision: this.revision });
  }
  private store(filters: SavedSet): void {
    const person = this.session!;
    const cities = textOf(filters.cities);
    const replaced = this.rows.get(person);
    const choice = [...this.made].reverse().find((made) => made.cities === cities);
    if (choice?.person !== person) this.broken.push(`step ${this.step}: ${person} was given "${cities}"`);
    // A pick made before the first read is laid over the stored set, so it takes no newer set's place.
    const isLaidOver = choice?.isEarly === true && !choice.isStored;
    if (choice && !isLaidOver && replaced && replaced.step > choice.step)
      this.broken.push(`step ${this.step}: the choice of step ${choice.step} replaced a newer one, ${replaced.from}`);
    if (isLaidOver) {
      const kept = textOf(choice!.isWhole ? [] : replaced?.filters.kinds);
      if (textOf(filters.kinds) !== kept)
        this.broken.push(
          `step ${this.step}: a pick before the first read stored kinds "${filters.kinds}", not "${kept}"`,
        );
    }
    if (choice?.isBlind && replaced && replaced.tab !== this.tab)
      this.broken.push(`step ${this.step}: the choice of step ${choice.step} replaced a set its tab never read`);
    if (choice) choice.isStored = true;
    this.rows.set(person, {
      filters,
      revision: this.revision + 1,
      from: 'here',
      step: choice?.step ?? this.step,
      tab: this.tab,
    });
  }

  /** Opens a page; its address names `linked` as a city, or no filter at all. */
  async openPage(linked = ''): Promise<void> {
    const router = await eventsRouter(`/organizations/${ORG}/events${linked && `?cities=${linked}`}`);
    const filters = (this.filters = ref<AddressFilterQuery>(linked ? { cities: [linked] } : {}));
    let controls!: ReturnType<typeof useSavedFilters>;
    this.page = mount(
      defineComponent({
        setup() {
          controls = useSavedFilters({
            organizationId: () => ORG,
            canRead: () => true,
            write: () => filters.value,
            read: (query) => (filters.value = { ...query }),
          });
          return () => null;
        },
      }),
      { global: { plugins: [router] } },
    );
    this.controls = controls;
    this.isLinked = linked !== '';
    await flushPromises();
  }
  async closePage(): Promise<void> {
    this.page?.unmount();
    this.page = null;
    await flushPromises();
  }
  /** Lets the pause a choice waits out go by. */
  async pause(): Promise<void> {
    await vi.advanceTimersByTimeAsync(savedFiltersDelay);
    await flushPromises();
  }

  private async show(cities: readonly string[], isClear = false): Promise<void> {
    const isBlind = !this.knows && this.readFailed;
    const isEarly = !this.knows && !this.readFailed;
    if (isEarly && isClear) this.clearedEarly = true;
    this.isLinked = false;
    this.made.push({
      person: this.atTab,
      cities: textOf(cities),
      step: this.step,
      isBlind,
      isEarly,
      isWhole: this.clearedEarly,
      isStored: false,
      isTold: false,
    });
    // "Clear all" empties every filter of the card.
    this.filters.value = isClear ? {} : { ...this.filters.value, cities };
    await flushPromises();
  }
  /** Picks these cities, by default one more than the page shows, which no other choice has. */
  async choose(...cities: string[]): Promise<void> {
    this.count += 1;
    await this.show(cities.length ? cities : [...this.shown.split(',').filter(Boolean), `c${this.count}`]);
  }
  async chooseAndSave(...cities: string[]): Promise<void> {
    await this.choose(...cities);
    await this.pause();
  }
  /** "Clear all", which the card offers only while something is chosen. */
  async clear(): Promise<void> {
    if (!this.shown) return;
    const cleared = this.show([], true);
    this.controls!.clear();
    await cleared;
    await this.pause();
  }
  /** Leaves for a page without filters and comes back to one whose address names none. */
  async changePage(): Promise<void> {
    await this.closePage();
    await this.openPage();
    const isReachable = this.session && this.refuses !== 'everything' && !this.heldReads;
    const expected = this.unsaved?.cities ?? (isReachable ? this.stored : this.answered);
    if (this.shown !== expected)
      this.broken.push(`step ${this.step}: a page opened with "${this.shown}", not "${expected}"`);
  }
  /** Leaves for a page whose address holds filters of its own, as a link's does. */
  async openLink(): Promise<void> {
    await this.closePage();
    const linked = `l${(this.count += 1)}`;
    await this.openPage(linked);
    if (this.shown !== linked)
      this.broken.push(`step ${this.step}: a link's page opened with "${this.shown}", not "${linked}"`);
  }
  /** "Save" on the notice of a link's page, where it shows. */
  async saveLink(): Promise<void> {
    if (!this.isLinked || !this.controls!.offer.value) return;
    const shown = this.shown.split(',');
    const saved = this.show(shown);
    this.controls!.acceptOffer();
    await saved;
    await this.pause();
  }
  /** Closes the tab and opens the app in a new one, which holds nothing of the old one. */
  async openNewTab(): Promise<void> {
    await this.leaveTab();
    await this.closePage();
    forgetSavedFilters();
    window.sessionStorage.clear();
    // What the old tab had still to send went with it.
    for (const made of this.made) made.isTold = true;
    this.forget();
    this.tab += 1;
    await this.openPage();
  }
  /** What the tab knows of the stored set is gone, and no read of its old pages is answered. */
  private forget(): void {
    this.answered = '';
    this.knows = false;
    this.readFailed = false;
    this.clearedEarly = false;
    if (this.heldReads) this.heldReads = [];
  }
  /** Holds every read from here on, until `answerReads`. */
  holdReads(): void {
    this.heldReads ??= [];
  }
  /** Answers the reads held, or refuses them with a 500, and holds no more. */
  async answerReads(isRefused = false): Promise<void> {
    const held = this.heldReads;
    this.heldReads = null;
    held?.forEach((answer) => answer(isRefused));
    await flushPromises();
  }
  /** The tab goes to the browser's page cache, or is closed. */
  async leaveTab(): Promise<void> {
    window.dispatchEvent(new Event('pagehide'));
    await flushPromises();
  }
  async endSession(): Promise<void> {
    this.session = null;
    this.tellSession();
    await this.pause();
  }
  /** The session ends at the server and the tab does not know yet. */
  async endSessionUnseen(): Promise<void> {
    this.session = null;
  }
  /** The tab's person signs in again in another tab, which this one does not know yet. */
  async renewSessionUnseen(): Promise<void> {
    this.session = this.atTab;
    this.isRenewed = true;
  }
  async signIn(person: Person): Promise<void> {
    const isOther = person !== this.atTab;
    this.session = person;
    this.atTab = person;
    if (isOther) {
      this.made = [];
      this.forget();
    }
    this.tellSession();
    // The frame builds the open place anew for another person.
    if (isOther) {
      await this.closePage();
      await this.openPage();
    }
    await this.pause();
  }
  /** The person saves at another device; what they chose here before has gone out by then. */
  async saveElsewhere(city = `e${(this.count += 1)}`): Promise<void> {
    // A kept choice that waits on a read cannot have gone out; one made before the first read goes over this set.
    if (this.heldReads && this.unsaved && !this.unsaved.isEarly) await this.answerReads();
    await this.pause();
    const revision = (this.rows.get(this.atTab)?.revision ?? 0) + 1;
    this.rows.set(this.atTab, {
      filters: savedSet({ cities: [city], kinds: [`k-${city}`] }),
      revision,
      from: 'elsewhere',
      step: this.step,
    });
  }

  /** Runs one step; an unsaved choice must still stand on the page after it, unless a link brought that page. */
  async take(action: () => Promise<void>): Promise<void> {
    this.step += 1;
    await action();
    const { unsaved } = this;
    if (unsaved && !this.isLinked && this.shown !== unsaved.cities)
      this.broken.push(`step ${this.step}: the page shows "${this.shown}", not the unsaved "${unsaved.cities}"`);
  }
  /** The outage ends and the tab's person is back: what was unsaved must be stored now, or told to have yielded. */
  async end(): Promise<void> {
    await this.take(async () => {
      this.refuses = 'nothing';
      this.loses = false;
      this.losesAll = false;
      await this.answerReads();
      await this.signIn(this.atTab);
      await this.changePage();
      if (this.unsaved) this.broken.push(`the choice of step ${this.unsaved.step} was lost`);
      if (this.shown !== this.stored)
        this.broken.push(`the page shows "${this.shown}", not the stored "${this.stored}"`);
    });
  }
}
