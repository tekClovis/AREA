import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';

// An OAuth redirect's `?error=`, as an i18n key: kept in state, dropped from the URL so a
// reload or a shared link does not show it again.
export function useErrorParam(
  toKey: (value: string) => string | null,
): [string | null, (key: string | null) => void] {
  const [params, setParams] = useSearchParams();
  const [key, setKey] = useState(() => {
    const value = params.get('error');
    return value === null ? null : toKey(value);
  });
  useEffect(() => {
    if (!params.has('error')) return;
    const rest = new URLSearchParams(params);
    rest.delete('error');
    setParams(rest, { replace: true });
  }, [params, setParams]);
  return [key, setKey];
}
