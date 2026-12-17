import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';

// A redirect's query param, mapped: kept in state, dropped from the URL so a reload or a
// shared link does not show it again.
export function useOnceParam<T>(
  name: string,
  map: (value: string | null) => T,
): [T, (value: T) => void] {
  const [params, setParams] = useSearchParams();
  const [value, setValue] = useState(() => map(params.get(name)));
  useEffect(() => {
    if (!params.has(name)) return;
    const rest = new URLSearchParams(params);
    rest.delete(name);
    setParams(rest, { replace: true });
  }, [name, params, setParams]);
  return [value, setValue];
}

// An OAuth redirect's `?error=`, as an i18n key.
export function useErrorParam(
  toKey: (value: string) => string | null,
): [string | null, (key: string | null) => void] {
  return useOnceParam('error', (value) =>
    value === null ? null : toKey(value),
  );
}
