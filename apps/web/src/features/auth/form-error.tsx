import { Alert, type AlertProps } from '@mantine/core';
import type { ReactNode } from 'react';
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { toFormProblem } from './problem.ts';

// Form-level error above the submit button; `role="alert"` makes screen readers read it.
export function FormError({
  children,
  ...props
}: { children: ReactNode } & Omit<AlertProps, 'children'>) {
  return (
    <Alert role="alert" variant="outline" color="var(--area-ink)" {...props}>
      {children}
    </Alert>
  );
}

// Shows a thrown API error on the right fields, or above the button when it names none.
export function applyProblem<T extends FieldValues>(
  err: unknown,
  fieldNames: readonly Path<T>[],
  setError: UseFormSetError<T>,
  setRoot: (key: string | null) => void,
): void {
  const { root, fields } = toFormProblem(err, fieldNames);
  for (const [name, message] of Object.entries(fields)) {
    setError(name as Path<T>, { type: 'server', message });
  }
  setRoot(root ?? null);
}
