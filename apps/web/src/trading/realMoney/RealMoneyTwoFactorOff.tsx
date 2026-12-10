import { Link } from 'react-router';
import { accountPath } from '../../account/tabs.js';
import { inlineLinkClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { REAL_MONEY_TWO_FACTOR_LINK, REAL_MONEY_TWO_FACTOR_OFF } from './realMoneyWords.js';

/**
 * Said instead of a form that cannot work: a person without two-factor cannot connect a key of the real exchange, and the way to turn it
 * on is in the same sentence. The server is the one that refuses; this only spares the person a form that ends in a refusal.
 */
export const RealMoneyTwoFactorOff = () => (
  <Alert tone="info">
    {REAL_MONEY_TWO_FACTOR_OFF}{' '}
    <Link to={accountPath('security')} className={inlineLinkClassName}>
      {REAL_MONEY_TWO_FACTOR_LINK}
    </Link>
  </Alert>
);
