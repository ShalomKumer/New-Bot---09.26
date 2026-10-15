// Fails when a production dependency carries a licence that is not on the allow-list below.
// Usage: pnpm licenses:check   (pipes `pnpm licenses list --prod --json` into this file).
// Why an allow-list: a copyleft licence (GPL, AGPL, SSPL ...) in code we ship can oblige us to publish our own
// source, and an unknown one is a legal question nobody has answered. A new kind of licence must stop here and be
// decided by a person, then be added below with the reason in docs/compliance.md.

const ALLOWED = new Set([
  '0BSD',
  'Apache-2.0',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'BlueOak-1.0.0',
  'CC0-1.0',
  'ISC',
  'MIT',
  'Unlicense',
]);

/** True when an SPDX expression - "MIT", "(MIT OR Apache-2.0)", "(A AND B)" - is covered by the allow-list. */
export const isAllowed = (expression) => {
  const text = String(expression ?? '')
    .replace(/[()]/g, ' ')
    .trim();
  if (text === '') return false;
  if (/\sOR\s/.test(text)) return text.split(/\sOR\s/).some((part) => isAllowed(part));
  if (/\sAND\s/.test(text)) return text.split(/\sAND\s/).every((part) => isAllowed(part));
  return ALLOWED.has(text);
};

/** `byLicence` is the shape `pnpm licenses list --json` prints: { "<licence>": [{ name, versions }, ...] }. */
export const findViolations = (byLicence) =>
  Object.entries(byLicence)
    .filter(([licence]) => !isAllowed(licence))
    .flatMap(([licence, packages]) =>
      packages.map((pkg) => ({ name: pkg.name, versions: pkg.versions ?? [], licence })),
    );

const readStdin = async () => {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
};

const main = async () => {
  let byLicence;
  try {
    byLicence = JSON.parse(await readStdin());
  } catch {
    console.error(
      'licenses:check: the input is not the JSON of `pnpm licenses list --prod --json`.',
    );
    process.exitCode = 2;
    return;
  }

  const total = Object.values(byLicence).reduce((sum, packages) => sum + packages.length, 0);
  if (total === 0) {
    // An empty list means the command failed quietly; passing on nothing would be a false green.
    console.error('licenses:check: no packages were listed, so nothing was checked.');
    process.exitCode = 2;
    return;
  }

  const violations = findViolations(byLicence);
  if (violations.length === 0) {
    process.stdout.write(
      `licenses:check: ${total} production packages, all under an allowed licence.\n`,
    );
    return;
  }

  console.error(
    `licenses:check: ${violations.length} package(s) under a licence that is not allowed:`,
  );
  for (const v of violations) {
    console.error(`  ${v.name}@${v.versions.join(',')}  ${v.licence}`);
  }
  console.error('Do not ship them. See docs/compliance.md, "Open-source licences".');
  process.exitCode = 1;
};

// Run only when executed, not when imported (the checks above are exported so a test can use them).
if (process.argv[1]?.endsWith('check-licenses.mjs')) await main();
