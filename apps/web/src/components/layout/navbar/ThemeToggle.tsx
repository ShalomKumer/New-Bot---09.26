import { useTheme } from '../../../contexts/ThemeContext.js';
import { MoonIcon, SunIcon } from '../../ui/icons.js';
import { iconButton } from './navbarStyles.js';

/** Flips between the light and the dark theme; remembering the choice is the theme context's job. */
export const ThemeToggle = () => {
  const { theme, toggleTheme } = useTheme();
  const dark = theme === 'dark';

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={dark ? 'מצב בהיר' : 'מצב כהה'}
      aria-pressed={dark}
      className={iconButton}
    >
      {dark ? <SunIcon /> : <MoonIcon />}
    </button>
  );
};
