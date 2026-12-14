import {
  NumberInput,
  Select,
  Switch,
  Text,
  TextInput,
  Textarea,
} from '@mantine/core';
import { useState, type FocusEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { checkField, emptyValue, type Field } from './schema-form.ts';

export type TextTarget = HTMLInputElement | HTMLTextAreaElement;

// One input per schema field (our renderer, ADR 0006). Its value lives in the definition;
// `error` comes from the server once #73 saves.
export function SchemaField({
  field,
  value,
  onChange,
  onFocusText,
  error,
}: {
  field: Field;
  value: unknown;
  onChange: (value: unknown) => void;
  // A text field remembers itself so the value picker can insert at its caret.
  onFocusText?: (el: TextTarget) => void;
  error?: string;
}) {
  const { t } = useTranslation();
  const [touched, setTouched] = useState(false);
  const check = touched ? checkField(field, value) : null;
  const shown = error ?? (check === null ? undefined : t(check));
  const common = {
    label: field.label,
    required: field.required,
    error: shown,
    onBlur: () => setTouched(true),
  };
  const text = typeof value === 'string' ? value : '';
  const focusText = (e: FocusEvent<TextTarget>) =>
    onFocusText?.(e.currentTarget);
  // A cleared field stores null or no key, never "" (emptyValue).
  const setText = (v: string) => onChange(v === '' ? emptyValue(field) : v);

  switch (field.kind) {
    case 'text':
      return (
        <TextInput
          {...common}
          value={text}
          onFocus={focusText}
          onChange={(e) => setText(e.currentTarget.value)}
        />
      );
    case 'longText':
      return (
        <Textarea
          {...common}
          autosize
          minRows={2}
          maxRows={8}
          value={text}
          onFocus={focusText}
          onChange={(e) => setText(e.currentTarget.value)}
        />
      );
    case 'number':
      return (
        <NumberInput
          {...common}
          value={typeof value === 'number' ? value : ''}
          min={field.minimum}
          max={field.maximum}
          onChange={(v) =>
            onChange(typeof v === 'number' ? v : emptyValue(field))
          }
        />
      );
    case 'boolean':
      return (
        <Switch
          label={field.label}
          color="dark"
          checked={value === true}
          onChange={(e) => onChange(e.currentTarget.checked)}
        />
      );
    case 'select':
      return (
        <Select
          {...common}
          data={field.options ?? []}
          value={typeof value === 'string' ? value : null}
          clearable={!field.required}
          onChange={(v) => onChange(v ?? emptyValue(field))}
        />
      );
    case 'unsupported':
      return (
        <Text size="sm" c="dimmed">
          {field.label}: {t('builder.unsupported')}
        </Text>
      );
  }
}
