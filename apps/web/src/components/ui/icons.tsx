import type { ComponentProps } from 'react';

type IconProps = Omit<ComponentProps<'svg'>, 'children'>;

/** The frame of every icon: a 24-unit drawing in the text colour, hidden from a screen reader. */
const Svg = ({ className = 'size-5', ...rest }: ComponentProps<'svg'>) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    className={className}
    {...rest}
  />
);

/** A check mark. */
export const CheckIcon = (props: IconProps) => (
  <Svg strokeWidth={3} {...props}>
    <path d="M5 12.5l4.5 4.5L19 7" />
  </Svg>
);

/** A sun: the theme switch shows it in the dark theme. */
export const SunIcon = (props: IconProps) => (
  <Svg {...props}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41" />
  </Svg>
);

/** A moon: the theme switch shows it in the light theme. */
export const MoonIcon = (props: IconProps) => (
  <Svg {...props}>
    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
  </Svg>
);

/** Three lines: the button that opens the menu. */
export const MenuIcon = (props: IconProps) => (
  <Svg {...props}>
    <path d="M4 7h16M4 12h16M4 17h16" />
  </Svg>
);

/** A cross: the button that closes the menu. */
export const CloseIcon = (props: IconProps) => (
  <Svg {...props}>
    <path d="M6 6l12 12M18 6L6 18" />
  </Svg>
);

/** An open eye, for showing a hidden text. */
export const EyeIcon = (props: IconProps) => (
  <Svg {...props}>
    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
    <circle cx="12" cy="12" r="3" />
  </Svg>
);

/** A crossed eye, for hiding a shown text. */
export const EyeOffIcon = (props: IconProps) => (
  <Svg {...props}>
    <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24" />
    <path d="M1 1l22 22" />
  </Svg>
);

// Slowed down, not stopped, for a user who asked for less motion: a still arc would read as broken.
export const SpinnerIcon = ({ className = 'size-5', ...rest }: IconProps) => (
  <Svg
    className={`animate-spin motion-reduce:animate-[spin_3s_linear_infinite] ${className}`}
    {...rest}
  >
    <path d="M12 3a9 9 0 1 0 9 9" />
  </Svg>
);
