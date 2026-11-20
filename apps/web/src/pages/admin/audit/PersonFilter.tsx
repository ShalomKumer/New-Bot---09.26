import { Link } from 'react-router';
import { inlineLinkClassName } from '../../../dna/ui/buttons/buttonStyles.js';
import { TextButton } from '../../../dna/ui/buttons/TextButton.js';

/** A filter that came from a person's page and has no field of its own: shown, and removable. */
export const PersonFilter = ({
  prefix,
  id,
  onRemove,
}: {
  readonly prefix: string;
  readonly id: string;
  readonly onRemove: () => void;
}) => (
  <li className="flex flex-wrap items-center gap-x-2 rounded-xl border border-line bg-surface px-4 py-1">
    <span className="text-small">
      {prefix}{' '}
      <Link to={`/admin/users/${id}`} dir="ltr" className={`${inlineLinkClassName} break-all`}>
        {id}
      </Link>
    </span>
    <TextButton onClick={onRemove}>הסרת הסינון</TextButton>
  </li>
);
