import { FullWindowLoading } from '../../dna/system/FullWindowLoading.js';

/**
 * What a page shows while it is still asking who is signed in: the guards and the home page. Nothing for the first 400 ms, then Or
 * thinking over a small card, and a refresh when it takes long (docs/design/system-pages.md, round 2 and rule 5).
 */
export const SessionCheck = () => <FullWindowLoading />;
