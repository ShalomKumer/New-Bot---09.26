/** A version is the date a text took effect; it is written the way the log and the person's page write it. */
export const Version = ({ version }: { readonly version: string }) => (
  <bdi dir="ltr">{version}</bdi>
);
