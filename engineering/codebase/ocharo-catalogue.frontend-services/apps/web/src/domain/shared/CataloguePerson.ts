/** Represents the person an answer names for a save or a publish; `null` stands for nobody recorded. */
export interface CataloguePerson {
  readonly subject: string;
  /** The name they signed in with; null when their account carries none. */
  readonly name: string | null;
}
