import { Card } from '../../dna/ui/surfaces/Card.js';
import { WHAT_HAPPENS_STEPS, WHAT_HAPPENS_TITLE } from '../../trading/content.js';

/**
 * "מה קורה כשלוחצים" (docs/design/trading.md, round 1): the three steps that pressing "להתחיל לסחור" leads to, on the page of one
 * strategy, so the person knows before they press that the key must not be able to withdraw and that the risk is accepted at the end.
 * An ordered list, because the order is the point.
 */
export const WhatHappens = () => (
  <Card as="section" aria-labelledby="what-happens" className="gap-3">
    <h2 id="what-happens" className="text-field font-semibold">
      {WHAT_HAPPENS_TITLE}
    </h2>
    <ol role="list" className="flex list-decimal flex-col gap-2 ps-5 text-small text-muted">
      {WHAT_HAPPENS_STEPS.map((step) => (
        <li key={step}>{step}</li>
      ))}
    </ol>
  </Card>
);
