import { TwoFactorCodeInput } from '../../dna/form/TwoFactorCodeInput.js';
import { Input } from '../../dna/ui/fields/Input.js';
import { PROOF_LEAD, PROOF_LEGEND, PROOF_PASSWORD_LABEL } from './realMoneyWords.js';
import type { RealMoneyProofState } from './useRealMoneyProof.js';

export interface RealMoneyProofFieldsProps {
  readonly proof: RealMoneyProofState;
  /** While the request is being sent the fields are read-only, never disabled (a focus that vanishes is a lost user). */
  readonly readOnly?: boolean;
}

/**
 * The password and the two-factor code a person types to connect, replace or move a key of the real exchange. One group with a legend
 * and the sentence that says what happens to what is typed; a mistake is under its own field (the form puts the focus on the first).
 * The code field has the switch to a backup code, as everywhere a code is asked.
 */
export const RealMoneyProofFields = ({ proof, readOnly = false }: RealMoneyProofFieldsProps) => (
  <fieldset className="m-0 flex min-w-0 flex-col gap-(--sp-field) border-0 p-0">
    <legend className="mb-1 text-label font-medium">{PROOF_LEGEND}</legend>
    <p className="text-small text-muted">{PROOF_LEAD}</p>
    <Input
      label={PROOF_PASSWORD_LABEL}
      type="password"
      name="currentPassword"
      autoComplete="current-password"
      value={proof.currentPassword}
      onChange={proof.typed('currentPassword')}
      error={proof.errors.currentPassword}
      readOnly={readOnly}
    />
    <TwoFactorCodeInput
      value={proof.twoFactorCode}
      onChange={proof.typed('twoFactorCode')}
      error={proof.errors.twoFactorCode}
      backup={proof.backup}
      onBackupChange={proof.changeBackup}
      readOnly={readOnly}
    />
  </fieldset>
);
