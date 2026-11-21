import { Icon, type IconProps } from './Icon.js';

// One component per Tabler icon (the outline set, version 3.48.0, MIT: tabler/LICENSE): the path data of tabler/<name>.svg as
// JSX, named after the icon (arrow-left is ArrowLeftIcon) so that a person looking at tabler.io finds it here. The empty box
// that every file starts with (`stroke="none"`) is not drawn. `icons.test.tsx` compares each component with its file.

/** Tabler "alert-circle". */
export const AlertCircleIcon = (props: IconProps) => (
  <Icon paths={['M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0', 'M12 8v4', 'M12 16h.01']} {...props} />
);

/** Tabler "alert-triangle". */
export const AlertTriangleIcon = (props: IconProps) => (
  <Icon
    paths={[
      'M12 9v4',
      'M10.363 3.591l-8.106 13.534a1.914 1.914 0 0 0 1.636 2.871h16.214a1.914 1.914 0 0 0 1.636 -2.87l-8.106 -13.536a1.914 1.914 0 0 0 -3.274 0',
      'M12 16h.01',
    ]}
    {...props}
  />
);

/** Tabler "arrow-down". */
export const ArrowDownIcon = (props: IconProps) => (
  <Icon paths={['M12 5l0 14', 'M18 13l-6 6', 'M6 13l6 6']} {...props} />
);

/** Tabler "arrow-left" (mirrored in a right-to-left page). */
export const ArrowLeftIcon = (props: IconProps) => (
  <Icon paths={['M5 12l14 0', 'M5 12l6 6', 'M5 12l6 -6']} mirrored {...props} />
);

/** Tabler "arrow-up". */
export const ArrowUpIcon = (props: IconProps) => (
  <Icon paths={['M12 5l0 14', 'M18 11l-6 -6', 'M6 11l6 -6']} {...props} />
);

/** Tabler "bell". */
export const BellIcon = (props: IconProps) => (
  <Icon
    paths={[
      'M10 5a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3a4 4 0 0 0 2 3h-16a4 4 0 0 0 2 -3v-3a7 7 0 0 1 4 -6',
      'M9 17v1a3 3 0 0 0 6 0v-1',
    ]}
    {...props}
  />
);

/** Tabler "building-bank". */
export const BuildingBankIcon = (props: IconProps) => (
  <Icon
    paths={[
      'M3 21l18 0',
      'M3 10l18 0',
      'M5 6l7 -3l7 3',
      'M4 10l0 11',
      'M20 10l0 11',
      'M8 14l0 3',
      'M12 14l0 3',
      'M16 14l0 3',
    ]}
    {...props}
  />
);

/** Tabler "chart-candle". */
export const ChartCandleIcon = (props: IconProps) => (
  <Icon
    paths={[
      'M4 7a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v3a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -3',
      'M6 4l0 2',
      'M6 11l0 9',
      'M10 15a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v3a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -3',
      'M12 4l0 10',
      'M12 19l0 1',
      'M16 6a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v4a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -4',
      'M18 4l0 1',
      'M18 11l0 9',
    ]}
    {...props}
  />
);

/** Tabler "check". */
export const CheckIcon = (props: IconProps) => <Icon paths={['M5 12l5 5l10 -10']} {...props} />;

/** Tabler "circle-check". */
export const CircleCheckIcon = (props: IconProps) => (
  <Icon paths={['M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0', 'M9 12l2 2l4 -4']} {...props} />
);

/** Tabler "circle-x". */
export const CircleXIcon = (props: IconProps) => (
  <Icon paths={['M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0', 'M10 10l4 4m0 -4l-4 4']} {...props} />
);

/** Tabler "clock". */
export const ClockIcon = (props: IconProps) => (
  <Icon paths={['M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0', 'M12 7v5l3 3']} {...props} />
);

/** Tabler "copy". */
export const CopyIcon = (props: IconProps) => (
  <Icon
    paths={[
      'M7 9.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667l0 -8.666',
      'M4.012 16.737a2.005 2.005 0 0 1 -1.012 -1.737v-10c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1',
    ]}
    {...props}
  />
);

/** Tabler "device-mobile". */
export const DeviceMobileIcon = (props: IconProps) => (
  <Icon
    paths={[
      'M6 5a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2v-14',
      'M11 4h2',
      'M12 17v.01',
    ]}
    {...props}
  />
);

/** Tabler "external-link" (mirrored in a right-to-left page). */
export const ExternalLinkIcon = (props: IconProps) => (
  <Icon
    paths={[
      'M12 6h-6a2 2 0 0 0 -2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-6',
      'M11 13l9 -9',
      'M15 4h5v5',
    ]}
    mirrored
    {...props}
  />
);

/** Tabler "eye-off". */
export const EyeOffIcon = (props: IconProps) => (
  <Icon
    paths={[
      'M10.585 10.587a2 2 0 0 0 2.829 2.828',
      'M16.681 16.673a8.717 8.717 0 0 1 -4.681 1.327c-3.6 0 -6.6 -2 -9 -6c1.272 -2.12 2.712 -3.678 4.32 -4.674m2.86 -1.146a9.055 9.055 0 0 1 1.82 -.18c3.6 0 6.6 2 9 6c-.666 1.11 -1.379 2.067 -2.138 2.87',
      'M3 3l18 18',
    ]}
    {...props}
  />
);

/** Tabler "eye". */
export const EyeIcon = (props: IconProps) => (
  <Icon
    paths={[
      'M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0',
      'M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6',
    ]}
    {...props}
  />
);

/** Tabler "info-circle". */
export const InfoCircleIcon = (props: IconProps) => (
  <Icon paths={['M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0', 'M12 9h.01', 'M11 12h1v4h1']} {...props} />
);

/** Tabler "key". */
export const KeyIcon = (props: IconProps) => (
  <Icon
    paths={[
      'M16.555 3.843l3.602 3.602a2.877 2.877 0 0 1 0 4.069l-2.643 2.643a2.877 2.877 0 0 1 -4.069 0l-.301 -.301l-6.558 6.558a2 2 0 0 1 -1.239 .578l-.175 .008h-1.172a1 1 0 0 1 -.993 -.883l-.007 -.117v-1.172a2 2 0 0 1 .467 -1.284l.119 -.13l.414 -.414h2v-2h2v-2l2.144 -2.144l-.301 -.301a2.877 2.877 0 0 1 0 -4.069l2.643 -2.643a2.877 2.877 0 0 1 4.069 0',
      'M15 9h.01',
    ]}
    {...props}
  />
);

/** Tabler "loader-2". */
export const Loader2Icon = (props: IconProps) => (
  <Icon paths={['M12 3a9 9 0 1 0 9 9']} {...props} />
);

/** Tabler "lock". */
export const LockIcon = (props: IconProps) => (
  <Icon
    paths={[
      'M5 13a2 2 0 0 1 2 -2h10a2 2 0 0 1 2 2v6a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-6',
      'M11 16a1 1 0 1 0 2 0a1 1 0 0 0 -2 0',
      'M8 11v-4a4 4 0 1 1 8 0v4',
    ]}
    {...props}
  />
);

/** Tabler "logout" (mirrored in a right-to-left page). */
export const LogoutIcon = (props: IconProps) => (
  <Icon
    paths={[
      'M14 8v-2a2 2 0 0 0 -2 -2h-7a2 2 0 0 0 -2 2v12a2 2 0 0 0 2 2h7a2 2 0 0 0 2 -2v-2',
      'M9 12h12l-3 -3',
      'M18 15l3 -3',
    ]}
    mirrored
    {...props}
  />
);

/** Tabler "mail". */
export const MailIcon = (props: IconProps) => (
  <Icon
    paths={[
      'M3 7a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-10',
      'M3 7l9 6l9 -6',
    ]}
    {...props}
  />
);

/** Tabler "menu-2". */
export const Menu2Icon = (props: IconProps) => (
  <Icon paths={['M4 6l16 0', 'M4 12l16 0', 'M4 18l16 0']} {...props} />
);

/** Tabler "moon". */
export const MoonIcon = (props: IconProps) => (
  <Icon
    paths={['M12 3c.132 0 .263 0 .393 0a7.5 7.5 0 0 0 7.92 12.446a9 9 0 1 1 -8.313 -12.454l0 .008']}
    {...props}
  />
);

/** Tabler "pencil". */
export const PencilIcon = (props: IconProps) => (
  <Icon
    paths={['M4 20h4l10.5 -10.5a2.828 2.828 0 1 0 -4 -4l-10.5 10.5v4', 'M13.5 6.5l4 4']}
    {...props}
  />
);

/** Tabler "player-pause". */
export const PlayerPauseIcon = (props: IconProps) => (
  <Icon
    paths={[
      'M6 6a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -12',
      'M14 6a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -12',
    ]}
    {...props}
  />
);

/** Tabler "plus". */
export const PlusIcon = (props: IconProps) => (
  <Icon paths={['M12 5l0 14', 'M5 12l14 0']} {...props} />
);

/** Tabler "power". */
export const PowerIcon = (props: IconProps) => (
  <Icon paths={['M7 6a7.75 7.75 0 1 0 10 0', 'M12 4l0 8']} {...props} />
);

/** Tabler "robot". */
export const RobotIcon = (props: IconProps) => (
  <Icon
    paths={[
      'M6 6a2 2 0 0 1 2 -2h8a2 2 0 0 1 2 2v4a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2l0 -4',
      'M12 2v2',
      'M9 12v9',
      'M15 12v9',
      'M5 16l4 -2',
      'M15 14l4 2',
      'M9 18h6',
      'M10 8v.01',
      'M14 8v.01',
    ]}
    {...props}
  />
);

/** Tabler "shield". */
export const ShieldIcon = (props: IconProps) => (
  <Icon
    paths={['M12 3a12 12 0 0 0 8.5 3a12 12 0 0 1 -8.5 15a12 12 0 0 1 -8.5 -15a12 12 0 0 0 8.5 -3']}
    {...props}
  />
);

/** Tabler "sun". */
export const SunIcon = (props: IconProps) => (
  <Icon
    paths={[
      'M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0',
      'M3 12h1m8 -9v1m8 8h1m-9 8v1m-6.4 -15.4l.7 .7m12.1 -.7l-.7 .7m0 11.4l.7 .7m-12.1 -.7l-.7 .7',
    ]}
    {...props}
  />
);

/** Tabler "trash". */
export const TrashIcon = (props: IconProps) => (
  <Icon
    paths={[
      'M4 7l16 0',
      'M10 11l0 6',
      'M14 11l0 6',
      'M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12',
      'M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3',
    ]}
    {...props}
  />
);

/** Tabler "user". */
export const UserIcon = (props: IconProps) => (
  <Icon
    paths={['M8 7a4 4 0 1 0 8 0a4 4 0 0 0 -8 0', 'M6 21v-2a4 4 0 0 1 4 -4h4a4 4 0 0 1 4 4v2']}
    {...props}
  />
);

/** Tabler "x". */
export const XIcon = (props: IconProps) => (
  <Icon paths={['M18 6l-12 12', 'M6 6l12 12']} {...props} />
);
