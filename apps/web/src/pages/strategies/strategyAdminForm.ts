import type { AdminBot } from '../../api/botsClient.js';
import {
  validateBotName,
  validateBotSymbol,
  validateBotTimeframe,
  validateDescription,
  validateImageUrl,
  validateShortDescription,
} from './validation.js';

export type EditField =
  'name' | 'symbol' | 'timeframe' | 'shortDescription' | 'description' | 'imageUrl';

export type Values = Record<EditField, string>;

export type Errors = Partial<Record<EditField, string | undefined>>;

/** The form's values for a strategy as it stands: every field as text, an empty one as ''. */
export const valuesOf = (bot: AdminBot): Values => ({
  name: bot.name,
  symbol: bot.symbol,
  timeframe: bot.timeframe,
  shortDescription: bot.shortDescription ?? '',
  description: bot.description ?? '',
  imageUrl: bot.imageUrl ?? '',
});

export const SERVER_FIELD_MESSAGES: Readonly<Record<EditField, string>> = {
  name: 'השם אינו תקין',
  symbol: 'הסימבול אינו תקין',
  timeframe: 'טווח הזמן אינו תקין',
  shortDescription: 'התיאור הקצר אינו תקין',
  description: 'התיאור אינו תקין',
  imageUrl: 'קישור התמונה אינו תקין',
};

/** The message of each field of the form that fails its rule; a field that passes has none. */
export const validate = (values: Values): Errors => ({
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
