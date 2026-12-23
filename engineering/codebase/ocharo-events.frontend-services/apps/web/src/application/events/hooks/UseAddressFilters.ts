import { watch } from 'vue';
import { useRoute, useRouter, type LocationQuery, type LocationQueryRaw } from 'vue-router';

/** The query values a page's filters write; a key undefined or left out holds nothing. */
export type AddressFilterQuery = Readonly<Record<string, string | readonly string[] | undefined>>;

/** Defines filters held somewhere in a page, kept in step with the address. */
export interface AddressFilterState {
  /** The query keys the filters own; the query's other keys are never touched. */
  readonly keys: readonly string[];
  /** The query values the filters write now: a getter over reactive state. */
  write(): AddressFilterQuery;
  /** Takes the filters an address's query holds in place of the current ones. */
  read(query: LocationQuery): void;
  /** Whether the open address is the filters' own; while false they neither read nor write it. Always, by default. */
  active?(): boolean;
  /** Runs after an address brought other filters: the back button or a link, never the first read. */
  followed?(): void;
}

/** The non-empty strings a query value holds, whatever form it comes in. */
function textsOf(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value]).filter(
    (part): part is string => typeof part === 'string' && part !== '',
  );
}

/** The values of the owned keys as one text to compare; a key that holds nothing is left out. */
function comparable(keys: readonly string[], query: Readonly<Record<string, unknown>>): string {
  return JSON.stringify(
    [...keys]
      .sort()
      .map((key) => [key, textsOf(query[key])] as const)
      .filter(([, values]) => values.length > 0),
  );
}

/** Keeps a page's filters and its address in step, each following the other; call it in the page's setup. */
export function bindAddressFilters(state: AddressFilterState): void {
  const route = useRoute();
  const router = useRouter();
  const page = route.matched.at(-1);
  const here = () => route.matched.at(-1) === page && (state.active?.() ?? true);
  const held = () => comparable(state.keys, state.write());
  const addressed = () => comparable(state.keys, route.query);
  const nothing = comparable(state.keys, {});
  let writing = 0;
  /** The address the filters were last in place on. */
  let last = addressed();

  state.read(route.query);

  function write(): void {
    const query: LocationQueryRaw = Object.fromEntries(
      Object.entries(route.query).filter(([key]) => !state.keys.includes(key)),
    );
    for (const [key, value] of Object.entries(state.write()))
      if (value !== undefined) query[key] = typeof value === 'string' ? value : [...value];
    writing += 1;
    void router.replace({ query }).finally(() => {
      writing -= 1;
    });
  }

  watch(held, () => {
    if (here() && addressed() !== held()) write();
  });

  watch([addressed, here], ([address, isHere], [, wasHere]) => {
    if (!isHere) return;
    const left = last;
    last = address;
    if (writing > 0 || address === held()) return;
    // An entry left before the filters reached it, or one that names none, takes the filters held.
    if (!wasHere && (address === left || address === nothing)) return write();
    state.read(route.query);
    state.followed?.();
  });
}
