import { useTheme } from '../../../contexts/ThemeContext.js';
import { MoonIcon, SunIcon } from '../../icons/icons.js';
import { iconButton } from './headerStyles.js';

/** What the switch says it does: it names the theme it will take you to. One place, for the bar's button and the menu's row. */
export const themeSwitchLabel = (dark: boolean): string => (dark ? 'מצב בהיר' : 'מצב כהה');

/** Flips between the light and the dark theme; remembering the choice is the theme context's job. */
export const ThemeButton = () => {
  const { theme, toggleTheme } = useTheme();
  const dark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={themeSwitchLabel(dark)}
      aria-pressed={dark}
      className={iconButton}
    >
      {dark ? <SunIcon /> : <MoonIcon />}
    </button>
  );
};
