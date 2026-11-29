/** A library file's page. */
export const fileHref = (filename: string) =>
  `/files/${encodeURIComponent(filename)}`;
