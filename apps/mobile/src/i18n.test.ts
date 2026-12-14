import storage from '@react-native-async-storage/async-storage';
import { getLocales } from 'expo-localization';
import i18next from 'i18next';
import { changeLanguage, initI18n, pickLanguage } from './i18n.ts';

jest.mock('@react-native-async-storage/async-storage', () =>
  jest.requireActual(
    '@react-native-async-storage/async-storage/jest/async-storage-mock',
  ),
);
jest.mock('expo-localization', () => ({ getLocales: jest.fn() }));

const locales = getLocales as jest.Mock;

beforeEach(async () => {
  await storage.clear();
  locales.mockReturnValue([{ languageCode: 'en' }]);
});

describe('pickLanguage', () => {
  it.each([
    ['fr', 'en', 'fr'], // saved choice wins
    [null, 'fr', 'fr'], // device language
    [null, 'FR', 'fr'], // case-insensitive
    ['de', 'fr', 'fr'], // unsupported saved → device
    ['de', 'de', 'en'], // nothing supported → en
    [null, null, 'en'],
    [null, undefined, 'en'],
  ])('pickLanguage(%j, %j) is %j', (saved, device, expected) => {
    expect(pickLanguage(saved, device)).toBe(expected);
  });
});

describe('initI18n', () => {
  it('uses the saved language over the device one', async () => {
    await storage.setItem('language', 'fr');
    await initI18n();
    expect(i18next.language).toBe('fr');
    expect(i18next.t('settings.save')).toBe('Enregistrer');
  });

  it('uses English when nothing is saved and the device reports no language', async () => {
    locales.mockReturnValue([]);
    await initI18n();
    expect(i18next.language).toBe('en');
  });

  it('falls back to the device language when storage cannot be read', async () => {
    locales.mockReturnValue([{ languageCode: 'fr' }]);
    jest.spyOn(storage, 'getItem').mockRejectedValueOnce(new Error('disk'));
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    await initI18n();
    expect(i18next.language).toBe('fr');
  });
});

describe('changeLanguage', () => {
  it('switches the language and remembers it', async () => {
    await initI18n();
    await changeLanguage('fr');
    expect(i18next.language).toBe('fr');
    await expect(storage.getItem('language')).resolves.toBe('fr');
  });

  it('still switches, and warns, when the choice cannot be saved', async () => {
    await initI18n();
    jest.spyOn(storage, 'setItem').mockRejectedValueOnce(new Error('disk'));
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});

    await expect(changeLanguage('fr')).resolves.toBeUndefined();

    expect(i18next.language).toBe('fr');
    expect(warn).toHaveBeenCalled();
  });
});
