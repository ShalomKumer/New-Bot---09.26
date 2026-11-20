import { useTheme } from '../../contexts/ThemeContext.js';
import { MoonIcon, SunIcon } from '../icons/icons.js';
import { DnaRoot } from '../DnaRoot.js';
import { Button } from '../ui/buttons/Button.js';
import { AccountSection } from './sections/AccountSection.js';
import { AdminSection } from './sections/AdminSection.js';
import { ButtonsSection } from './sections/ButtonsSection.js';
import { CharacterSection } from './sections/CharacterSection.js';
import { ColorsSection } from './sections/ColorsSection.js';
import { FeedbackSection } from './sections/FeedbackSection.js';
import { FieldsSection } from './sections/FieldsSection.js';
import { IconsSection } from './sections/IconsSection.js';
import { SurfacesSection } from './sections/SurfacesSection.js';
import { SystemSection } from './sections/SystemSection.js';
import { ToolsSection } from './sections/ToolsSection.js';
import { TradingSection } from './sections/TradingSection.js';
import { TypeSection } from './sections/TypeSection.js';

/**
 * Every part of the DNA in every state it has, on one page that exists in development only (`/dev/dna`): where the look is read in a
 * real browser, in both themes and at a phone's width, before any page is built from it. The words and numbers are samples.
 */
export const DnaGallery = () => {
  const { theme, toggleTheme } = useTheme();

  return (
    <DnaRoot className="min-h-dvh">
      <main className="mx-auto flex max-w-5xl flex-col gap-(--sp-section) px-4 py-10">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-2">
            <h1 className="font-display text-display">גלריית העיצוב</h1>
            <p className="max-w-prose text-body text-muted">
              כל רכיב של ה-DNA בכל מצב שלו. דף לפיתוח בלבד: הנתונים והמילים הם דוגמאות.
            </p>
          </div>
          <Button variant="outline" onClick={toggleTheme}>
            {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
            {theme === 'dark' ? 'מצב בהיר' : 'מצב כהה'}
          </Button>
        </header>

        <ColorsSection />
        <TypeSection />
        <ButtonsSection />
        <FieldsSection />
        <FeedbackSection />
        <SurfacesSection />
        <CharacterSection />
        <SystemSection />
        <AccountSection />
        <TradingSection />
        <ToolsSection />
        <AdminSection />
        <IconsSection />
      </main>
    </DnaRoot>
  );
};
