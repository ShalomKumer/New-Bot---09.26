import { Link } from 'react-router';
import { accountPath } from '../account/tabs.js';
import { inlineLinkClassName } from '../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../dna/ui/feedback/Alert.js';
import { TWO_FACTOR_LINK, TWO_FACTOR_NOTE } from './content.js';

/** For an operator whose account has no two-factor yet: why the tools are missing, and the way to them (the security tab). */
export const TwoFactorNote = () => (
  <Alert tone="info">
    {TWO_FACTOR_NOTE}{' '}
    <Link to={accountPath('security')} className={inlineLinkClassName}>
      {TWO_FACTOR_LINK}
    </Link>
  </Alert>
);
