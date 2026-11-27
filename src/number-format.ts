// Numbers in the interface language: decimal comma in German, decimal point in English.
import { appLanguage } from './app-language';

const locale = () => (appLanguage() === 'en' ? 'en-GB' : 'de-DE');

export const formatNumber = (value: number, options: Intl.NumberFormatOptions = {}) =>
  new Intl.NumberFormat(locale(), options).format(value);

/** Orbital energies: two decimals, a real minus sign. */
export const eV = (value: number) =>
  formatNumber(value, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace('-', '−') + ' eV';
