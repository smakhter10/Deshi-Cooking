export type MessageValues = Readonly<Record<string, string | number>>;
export type MessageFormatter = (template: string, values?: MessageValues) => string;

export const formatMessage: MessageFormatter = (template, values) => values
  ? template.replace(/\{(\w+)\}/g, (placeholder, key: string) => String(values[key] ?? placeholder))
  : template;
