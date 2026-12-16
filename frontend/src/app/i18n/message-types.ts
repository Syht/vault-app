type PluralMessage = Readonly<{ one: string; other: string }>;

export type Message = string | PluralMessage;

export type TranslationOf<Catalog> = {
  readonly [Key in keyof Catalog]: Catalog[Key] extends string ? string : PluralMessage;
};

type PlaceholderNames<Text extends string> = Text extends `${string}{${infer Name}}${infer Rest}`
  ? Name | PlaceholderNames<Rest>
  : never;

type ParameterNames<Entry extends Message> = Entry extends string
  ? PlaceholderNames<Entry>
  : Entry extends PluralMessage
    ? 'count' | PlaceholderNames<Entry['one'] | Entry['other']>
    : never;

export type MessageArguments<Entry extends Message> = [ParameterNames<Entry>] extends [never]
  ? []
  : [parameters: { [Name in ParameterNames<Entry>]: Name extends 'count' ? number : string }];
