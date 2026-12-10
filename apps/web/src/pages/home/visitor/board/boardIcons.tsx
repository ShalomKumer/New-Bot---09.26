import type { ComponentType } from 'react';
import type { IconProps } from '../../../../dna/icons/Icon.js';
import { CircleCheckIcon, RobotIcon, UserIcon } from '../../../../dna/icons/icons.js';
import type { HomeBoardTarget } from '../../../../home/content.js';

/** The icon of each bot of the board: a person's own, another bot, and one that waits for the person to approve (manual mode). */
export const TARGET_ICON: Readonly<Record<HomeBoardTarget['id'], ComponentType<IconProps>>> = {
  mine: UserIcon,
  'other-first': RobotIcon,
  'other-second': RobotIcon,
  manual: CircleCheckIcon,
};

/** The square a tile's icon sits in. */
export const ICON_SQUARE =
  'flex size-11 shrink-0 items-center justify-center rounded-alert bg-surface-2 text-ink';
