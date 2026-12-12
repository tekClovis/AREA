import { useTranslation } from 'react-i18next';
import classes from './example-workflow.module.css';

// The side card of the sign-in mock: a four-step example workflow. The two-letter marks are
// service abbreviations, not translated text.
const steps = [
  { mark: 'GH', label: 'when', text: 'trigger', shape: classes.filled },
  { mark: '?', label: 'if', text: 'condition', shape: classes.diamond },
  { mark: 'TD', label: 'then', text: 'reaction', shape: undefined },
  { mark: 'TG', label: 'and', text: 'alert', shape: undefined },
] as const;

export function ExampleWorkflow() {
  const { t } = useTranslation();
  return (
    <aside aria-label={t('auth.example.label')} className={classes.card}>
      <p className={classes.title}>{t('auth.example.title')}</p>
      <ol className={classes.steps}>
        {steps.map((step) => (
          <li key={step.label} className={classes.step}>
            <div aria-hidden="true" className={classes.rail}>
              <span
                className={[classes.mark, step.shape].filter(Boolean).join(' ')}
              >
                <span>{step.mark}</span>
              </span>
              <span className={classes.line} />
            </div>
            <p className={classes.text}>
              <strong>{t(`auth.example.${step.label}`)}</strong>{' '}
              {t(`auth.example.${step.text}`)}
            </p>
          </li>
        ))}
      </ol>
    </aside>
  );
}
