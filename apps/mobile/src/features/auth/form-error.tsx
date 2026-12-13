import { tokens } from '@area/shared';
import type { ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';
import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { usePalette } from '../../components/use-palette.ts';
import { toFormProblem } from './problem.ts';

// Form-level error above the submit button; the alert role makes screen readers read it.
export function FormError({ children }: { children: ReactNode }) {
  const palette = usePalette();
  return (
    <Text
      accessibilityRole="alert"
      style={[
        styles.box,
        { backgroundColor: palette.surface, color: palette.ink },
      ]}
    >
      {children}
    </Text>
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

const styles = StyleSheet.create({
  box: {
    borderRadius: tokens.radius.card,
    paddingHorizontal: 18,
    paddingVertical: 12,
    fontSize: tokens.font.size.label,
  },
});
