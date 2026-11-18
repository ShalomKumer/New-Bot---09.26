import type { ComponentType } from 'react';
import { InfoCircleIcon, RobotIcon, ShieldIcon, UserIcon } from '../../dna/icons/icons.js';
import type { IconProps } from '../../dna/icons/Icon.js';

/**
 * The picture of each group of the help page, by the id of the group (`help/content.ts`). The sketch drew Tabler's "help" (a question
 * mark in a circle) for the first group; the information circle stands in for it, so no icon is downloaded for it. A test fails for a
 * group with no picture here.
 */
export const GROUP_ICONS: Readonly<Record<string, ComponentType<IconProps>>> = {
  how: InfoCircleIcon,
  bots: RobotIcon,
  account: UserIcon,
  privacy: ShieldIcon,
};

/** The picture of a group; a group added without one gets the information circle, and the test says so. */
export const iconOfGroup = (id: string): ComponentType<IconProps> =>
  GROUP_ICONS[id] ?? InfoCircleIcon;
