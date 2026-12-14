import type { Locale } from './locale';

// Record<Locale, …>: a new code in LOCALES fails to compile until its text exists.
const MAILS: Record<
  Locale,
  { subject: string; body: (link: string) => string }
> = {
  en: {
    subject: 'Confirm your AREA account',
    body: (link) =>
      [
        'Hello,',
        '',
        'Open this link to confirm your email address (valid 24 hours):',
        link,
        '',
        'If you did not create an account, ignore this mail.',
      ].join('\n'),
  },
  fr: {
    subject: 'Confirmez votre compte AREA',
    body: (link) =>
      [
        'Bonjour,',
        '',
        'Ouvrez ce lien pour confirmer votre adresse e-mail (valable 24 heures) :',
        link,
        '',
        "Si vous n'avez pas créé de compte, ignorez ce message.",
      ].join('\n'),
  },
};

export function confirmationMail(
  locale: Locale,
  link: string,
): { subject: string; text: string } {
  const mail = MAILS[locale];
  return { subject: mail.subject, text: mail.body(link) };
}
