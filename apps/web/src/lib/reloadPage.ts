/** Loads the page again from the start: the way out of a load that never ends and of a page that broke, with nothing kept in memory. */
export const reloadPage = (): void => {
  window.location.reload();
};
