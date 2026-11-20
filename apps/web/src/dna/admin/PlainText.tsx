/**
 * What a visitor wrote, as plain text: never markup and never turned into links (a first message may hold an address, and it stays text).
 * Each line has a direction of its own - a message that mixes Hebrew and English lines would otherwise read the second language backwards.
 */
export const PlainText = ({ text }: { readonly text: string }) => (
  <p className="flex flex-col whitespace-pre-wrap break-words leading-7">
    {text.split('\n').map((line, index) => (
      // The lines of one text, in a fixed order: the position is their identity.
      <span key={index} dir="auto" className="block min-h-7">
        {line.replace(/\r$/, '')}
      </span>
    ))}
  </p>
);
