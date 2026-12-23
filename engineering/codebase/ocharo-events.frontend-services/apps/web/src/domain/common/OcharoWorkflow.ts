import type {
  JsonValue,
  LocalizedText,
  StageClass,
  WorkflowModel,
  WorkflowSpec,
} from '@wod-sdk-beta/fe-events/contracts';

import { translateUi, type UiLocale } from './UiMessages';

/** The catalog the Events page reads (`Events:Catalog`); the mirrored routes serve only it. */
export const OcharoEventsCatalog = 'ocharo-fashion';

/** The interface languages every Ocharo text below is written in. */
const uiLocales: readonly UiLocale[] = ['en', 'uz', 'ru'];

/** One English interface phrase in the three interface languages, for a kit label. */
export function localized(source: string): LocalizedText {
  return Object.fromEntries(uiLocales.map((locale) => [locale, translateUi(source, locale)]));
}

/** Ocharo's eight stages, in order; an event Ocharo does not track yet reads as `candidate`. */
export const eventStatuses = [
  'candidate',
  'shortlisted',
  'applying',
  'applied',
  'confirmed',
  'attended',
  'skipped',
  'rejected',
] as const;
export type EventStatus = (typeof eventStatuses)[number];
export const ocharoDefaultStage: EventStatus = 'candidate';
/** The stored stage for Favorites, shared by existing tracking records and filter links. */
export const ocharoFavoritesStage: EventStatus = 'shortlisted';
export const statusLabels: Record<EventStatus, string> = {
  candidate: 'Candidate',
  shortlisted: 'Favorites',
  applying: 'Applying',
  applied: 'Applied',
  confirmed: 'Confirmed',
  attended: 'Attended',
  skipped: 'Skipped',
  rejected: 'Rejected',
};
/** What each stage means across organizations; a `lost` one stays out of the nearest deadlines. */
export const statusClasses: Record<EventStatus, StageClass> = {
  candidate: 'open',
  shortlisted: 'open',
  applying: 'active',
  applied: 'active',
  confirmed: 'active',
  attended: 'won',
  skipped: 'lost',
  rejected: 'lost',
};

/** The stages a team has left: the feed hides them until asked (OE05), and a digest leaves them out by default. */
export const ocharoClosedStages: readonly EventStatus[] = ['skipped', 'rejected'];
/** The stages of an event Ocharo was pursuing, which must be closed once the event has ended (OE12). */
export const ocharoPursuingStages: readonly EventStatus[] = [ocharoFavoritesStage, 'applying', 'applied', 'confirmed'];
/** How a past event Ocharo was pursuing closes: it took part, or it let the event go. */
export const ocharoClosingStages: readonly EventStatus[] = ['attended', 'skipped'];

/** The tracking fields Ocharo keeps: how to take part and its own cost, plus the source link the Desk import kept. */
export const trackingFieldKeys = { participation: 'participation', cost: 'cost', sourceUrl: 'sourceUrl' } as const;

/** Ocharo's workflow as WoD Events should hold it; `ocharo-workflow.json` in the deployment mirrors it. */
export function ocharoWorkflowSpec(): Omit<WorkflowSpec, 'expectedRevision'> {
  return {
    stages: eventStatuses.map((key) => ({ key, label: localized(statusLabels[key]), class: statusClasses[key] })),
    defaultStage: ocharoDefaultStage,
    fields: {
      type: 'object',
      properties: {
        [trackingFieldKeys.participation]: {
          type: 'string',
          title: localized('How to take part'),
          maxLength: 2000,
          format: 'textarea',
        },
        [trackingFieldKeys.cost]: { type: 'string', title: localized("Ocharo's cost"), maxLength: 500 },
        [trackingFieldKeys.sourceUrl]: {
          type: 'string',
          title: localized('Source link'),
          format: 'uri',
          readOnly: true,
        },
      },
    },
  };
}

/** Ocharo's stages for the kit's stage labels and pickers (the feed, the deadlines panel, the digest editor). */
export function ocharoWorkflow(): Pick<WorkflowModel, 'stages' | 'defaultStage'> {
  const { stages, defaultStage } = ocharoWorkflowSpec();
  return { stages, defaultStage };
}

type JsonObject = { readonly [key: string]: JsonValue };
const isJsonObject = (value: JsonValue | undefined): value is JsonObject =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

/** Keeps the stored fields' schema, adding Ocharo's title to a field that has none. */
function fieldsForPage(stored: JsonValue | undefined, wanted: JsonValue | undefined): JsonValue | undefined {
  const storedProperties = isJsonObject(stored) ? stored.properties : undefined;
  if (!isJsonObject(storedProperties)) return wanted;
  const wantedProperties = isJsonObject(wanted) && isJsonObject(wanted.properties) ? wanted.properties : {};
  const properties = Object.fromEntries(
    Object.entries(storedProperties).map(([key, property]) => {
      const wantedProperty = wantedProperties[key];
      return isJsonObject(property) &&
        property.title === undefined &&
        isJsonObject(wantedProperty) &&
        wantedProperty.title
        ? [key, { ...property, title: wantedProperty.title }]
        : [key, property];
    }),
  );
  return { ...(stored as JsonObject), properties };
}

/** The workflow the page shows for the one stored: Ocharo's labels fill what it lacks; revision 0 reads as the spec. */
export function workflowForPage(stored: WorkflowModel): WorkflowModel {
  const wanted = ocharoWorkflowSpec();
  if (stored.revision === 0) return { ...wanted, revision: 0 };
  const labels = new Map(wanted.stages.map((stage) => [stage.key, stage.label]));
  const fields = fieldsForPage(stored.fields, wanted.fields);
  return {
    ...stored,
    stages: stored.stages.map((stage) => {
      const ocharoLabel = labels.get(stage.key);
      return {
        ...stage,
        label:
          stage.key === ocharoFavoritesStage ? { ...stage.label, ...ocharoLabel } : { ...ocharoLabel, ...stage.label },
      };
    }),
    ...(fields === undefined ? {} : { fields }),
  };
}
