import { logoIcon } from '@area/shared';
import { Icon } from './icon.tsx';

// The AREA mark from the mock, shared with mobile.
export function Logo() {
  return <Icon icon={logoIcon} height={18} label="AREA" />;
}
