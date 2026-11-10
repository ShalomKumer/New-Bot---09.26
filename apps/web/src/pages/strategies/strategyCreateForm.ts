import {
  validateBotKey,
  validateBotName,
  validateBotSymbol,
  validateBotTimeframe,
  validateDescription,
  validateImageUrl,
  validateShortDescription,
} from './validation.js';

export type Field =
  'key' | 'name' | 'symbol' | 'timeframe' | 'shortDescription' | 'description' | 'imageUrl';

export type Values = Record<Field, string>;

export type Errors = Partial<Record<Field, string | undefined>>;

export const EMPTY: Values = {
  key: '',
  name: '',
  symbol: '',
  timeframe: '',
  shortDescription: '',
  description: '',
  imageUrl: '',
};

export const SERVER_FIELD_MESSAGES: Readonly<Record<Field, string>> = {
  key: 'המזהה אינו תקין',
  name: 'השם אינו תקין',
  symbol: 'הסימבול אינו תקין',
  timeframe: 'טווח הזמן אינו תקין',
  shortDescription: 'התיאור הקצר אינו תקין',
  description: 'התיאור אינו תקין',
  imageUrl: 'קישור התמונה אינו תקין',
};

/** The message of each field of the form that fails its rule; a field that passes has none. */
export const validate = (values: Values): Errors => ({
  key: validateBotKey(values.key),
  name: validateBotName(values.name),
  symbol: validateBotSymbol(values.symbol),
  timeframe: validateBotTimeframe(values.timeframe),
  shortDescription: validateShortDescription(values.shortDescription),
  description: validateDescription(values.description),
  imageUrl: validateImageUrl(values.imageUrl),
});

/** Whether any field of the form has a message. */
export const hasErrors = (errors: Errors): boolean =>
  Object.values(errors).some((message) => message !== undefined);
