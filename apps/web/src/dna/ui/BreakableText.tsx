/**
 * A text with one place where a line may break: right after the first `@`, so an address that does not fit one line splits into the
 * name and the domain and never in the middle of either. The text itself is not changed (a `<wbr>` is no character), so what a screen
 * reader says and what is copied is the address as it was. A text with no `@` is returned as it is.
 */
export const BreakableText = ({ children }: { readonly children: string }) => {
  const at = children.indexOf('@');
  if (at === -1) return <>{children}</>;
  return (
    <>
      {children.slice(0, at + 1)}
      <wbr />
      {children.slice(at + 1)}
    </>
  );
};
