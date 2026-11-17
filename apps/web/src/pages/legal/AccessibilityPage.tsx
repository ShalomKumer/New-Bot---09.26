import { DocumentPage } from '../../dna/document/DocumentPage.js';
import { ACCESSIBILITY, ACCESSIBILITY_VERSION } from '../../legal/accessibility.js';
import { DRAFT_NOTICE } from '../../legal/documents.js';
import { versionDateLabel } from '../../lib/versionDate.js';

/**
 * The accessibility statement (iron rule A6), open to everyone and linked from every foot: the fourth document of the site, in the
 * layout of the other three (docs/design/legal.md, round 4). It is a draft with blanks only the operator can fill (the coordinator and
 * the ways to reach them, L11), so it stays under the draft notice with the blanks in butter until then.
 */
export const AccessibilityPage = () => (
  <DocumentPage
    title={ACCESSIBILITY.title}
    published={{
      dateTime: ACCESSIBILITY_VERSION,
      label: versionDateLabel(ACCESSIBILITY_VERSION),
    }}
    notice={DRAFT_NOTICE}
    summary={ACCESSIBILITY.summary}
    sections={ACCESSIBILITY.sections}
  />
);
