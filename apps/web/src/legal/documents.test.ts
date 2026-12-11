import { createHash } from 'node:crypto';
import {
  CONTACT_MESSAGE_MAX_LENGTH,
  CONTACT_VISITOR_MESSAGE_DAYS,
  CURRENT_LEGAL_VERSIONS,
  legalDocumentSchema,
  type LegalDocument,
} from '@app/shared';
import { describe, expect, it } from 'vitest';
import { MESSAGES_LINK, PERSON_THREAD } from '../conversation/content.js';
import { DRAFT_NOTICE, LEGAL_DOCUMENTS } from './documents.js';

/**
 * A tripwire, not a lock: it makes changing the text of a document an explicit act. Each entry is a
 * version that was published and the fingerprint of its text; the LAST one is the version in force.
 *
 * To change a document: move its version in `packages/shared/src/domain/legal.ts` to today's date and
 * ADD an entry here for it. Never edit an entry that was published - a person accepted exactly that
 * text, and the evidence of it (the `consents` collection) points at this version.
 */
const PUBLISHED: Readonly<Record<LegalDocument, readonly { version: string; sha256: string }[]>> = {
  terms: [
    {
      version: '2026-10-10',
      sha256: '7e2abe1c7bf88eb28306b85ece85164ab46d59143c0bf593c4052882130a86cd',
    },
  ],
  privacy: [
    {
      version: '2026-10-10',
      sha256: '6056b81f35a22c96b248b0c1468dccb78012021f69fd9e130d29d59f9076f45f',
    },
    // The contact messages (what is kept, who sees it, for how long) - iron rule L1.
    {
      version: '2026-10-15',
      sha256: '1c102b53859d29c42bfbf96404402d331774e39cf689122a4dd3a8666fdf3192',
    },
    // The conversation with the support inside a request (what is kept, how the answers are signed, how long) - iron rule L1.
    {
      version: '2026-11-21',
      sha256: '2a5393a60c199480806f22c27d159d55a59ec01e5af4fb2b7f135355ce0f5f67',
    },
    // What a manual bot is offered and what the person decided (the decision and its time), and the mode of a bot - iron rule L1.
    {
      version: '2026-11-24',
      sha256: '5668c64e5c1119afc2342a286815dd42beb7c8971097c5303c6b91754fa89b26',
    },
    // An order that waits while its exchange does not answer, and what the person decided about it - iron rule L1.
    {
      version: '2026-11-25',
      sha256: 'ebbe834f76f955918c4d97e9371ca293c4b048644b51ef492c522957f960d3d8',
    },
    // The numbers of a bot (computed from confirmed orders, shown to the person and to the operator, every look of the operator recorded), the balance of a bot (read from the exchange after its orders and once a day, stored with the time it was read), and the refused key as a reason an order waits - iron rule L1. The entry was not published when the balance was added to it (same day, 2026-12-05, no server was running on it), so its fingerprint moved.
    {
      version: '2026-12-05',
      sha256: 'b20b32805b00eff5cac590a197f01960cb56df27acfc1cfcd03ec03a87659247',
    },
    // The hosting provider, the database provider, the mail provider and the region, written in place of their blanks now that the accounts exist and the facts are true - iron rules L1, H1. A server has been running since 2026-12-07 and the owner accepted 2026-12-05, so this is a new version, not a move of that one.
    {
      version: '2026-12-09',
      sha256: 'cd69a1fd40a5f41b29a92b9d6c9c80159c2bb4e2ced96ea3fd2dc5339a23621f',
    },
    // Cloudflare's Turnstile on the registration, the reset request and the visitor's contact form: what it receives, why, that the site keeps no result of it, and what is not known of its browser storage - iron rules L1, L3, L6, H1. The version is the day after the one in force because 2026-12-09 was already published to a running server.
    {
      version: '2026-12-10',
      sha256: '52e39fcca20f37c5705fbcc64f3f14bd6491f96c96a3d59c869a15ac8ece41f8',
    },
    // The daily encrypted copy of the whole database: where it goes (Amazon S3, Frankfurt), that the server cannot read it, that it is deleted after 30 days, and that an erased account stays in the copies made before until then - iron rules L1, L8, L9, H1. The version is the day after the one in force because 2026-12-10 may already have been published to a running server (the server is updated from `dev`).
    {
      version: '2026-12-11',
      sha256: 'dcffb2a91a7a7936d76da46b5a5370c47eb3be8967883dd4e66e689f394623a3',
    },
    // The person's display choice (hide the amounts of money, the eye button of the bar), kept on the account so that it follows them to every device - iron rule L1.
    {
      version: '2026-12-12',
      sha256: '2f2b25fae4edbf7bc1be17cabb27e5729da7748e96925257bc9b47419e9be991',
    },
  ],
  risk: [
    {
      version: '2026-10-10',
      sha256: '6ed4e2663cb175ed7177cdda9770f8a7e0afcb622e33cace3d09a1926260ff80',
    },
  ],
};

const fingerprint = (document: LegalDocument): string =>
  createHash('sha256').update(JSON.stringify(LEGAL_DOCUMENTS[document].content)).digest('hex');

describe.each(legalDocumentSchema.options)('the %s document', (document) => {
  const published = PUBLISHED[document];
  const latest = published[published.length - 1];

  it('is shown at the version the API accepts', () => {
    expect(LEGAL_DOCUMENTS[document].version).toBe(CURRENT_LEGAL_VERSIONS[document]);
  });

  it('has its version in force as the last published one, and versions only go forward', () => {
    expect(latest?.version).toBe(CURRENT_LEGAL_VERSIONS[document]);
    const versions = published.map((entry) => entry.version);
    expect(versions).toEqual([...versions].sort());
    expect(new Set(versions).size).toBe(versions.length);
  });

  it('has the text that was published under that version', () => {
    expect(
      fingerprint(document),
      `The text of "${document}" changed. Move CURRENT_LEGAL_VERSIONS.${document} to a new date ` +
        `and add { version, sha256: '${fingerprint(document)}' } to PUBLISHED - do not edit an old entry.`,
    ).toBe(latest?.sha256);
  });

  it('has no empty heading, summary or paragraph', () => {
    const { content } = LEGAL_DOCUMENTS[document];
    expect(content.title.trim()).not.toBe('');
    expect(content.summary.trim()).not.toBe('');
    expect(content.sections.length).toBeGreaterThan(0);
    for (const section of content.sections) {
      expect(section.heading.trim()).not.toBe('');
      expect(section.paragraphs.length + (section.bullets?.length ?? 0)).toBeGreaterThan(0);
      for (const text of [...section.paragraphs, ...(section.bullets ?? [])]) {
        expect(text.trim()).not.toBe('');
      }
    }
  });
});

describe('the privacy policy and the contact form (iron rules L1, L5)', () => {
  // What the form promises a sender is what the policy says and what the database does. The days are one
  // constant; this ties the policy to it, so a change of the number cannot leave the text behind.
  const sectionOf = (heading: string) =>
    LEGAL_DOCUMENTS.privacy.content.sections.find((section) => section.heading === heading);
  const textOf = (heading: string): string => {
    const section = sectionOf(heading);
    return [...(section?.paragraphs ?? []), ...(section?.bullets ?? [])].join('\n');
  };

  it('says what a message holds, who can read it, and that the log keeps no text', () => {
    const collected = textOf('איזה מידע נאסף');
    expect(collected).toContain('פניות אלינו');
    expect(collected).toContain('הנושא שבחרתם והטקסט');
    expect(collected).toContain('ואיש לא מאמת שהיא שלו');
    // The log is not said to hold "only" the topic: it holds the IP and the browser too, like every entry.
    expect(collected).toContain(
      'עם כתובת ה-IP והדפדפן כמו בכל פעולה, אבל בלי הטקסט ובלי הכתובת שהוקלדה',
    );
    expect(collected).not.toContain('נרשם רק');
    expect(collected).toContain('הפניות נגישות למפעיל');
  });

  it('says how long a message is kept - the visitor’s days are the shared constant', () => {
    const kept = textOf('כמה זמן המידע נשמר');
    expect(kept).toContain(`נמחקת אחרי ${CONTACT_VISITOR_MESSAGE_DAYS} יום`);
    expect(kept).toContain('כל עוד החשבון קיים, ונמחקת יחד איתו');
    expect(kept).toContain('או מוקדם יותר אם נמחק חשבון שיש בו אותה כתובת');
  });

  it('names the purpose of a message, and that an answer inside the site is not sent by email', () => {
    expect(textOf('למה אנחנו משתמשים במידע')).toContain('לקרוא ולענות לפניות');
    expect(textOf('למה אנחנו משתמשים במידע')).toContain('ולנהל את השיחה בפנייה שנשלחה מחשבון');
    expect(textOf('למי המידע עובר')).toContain('נשמרת באתר בלבד: האתר לא שולח אותה בדוא"ל');
    expect(textOf('למי המידע עובר')).not.toContain('האתר עצמו לא שולח תשובות לפניות');
  });

  it('says what the conversation keeps - the answers as "the support", who wrote them kept for security only, no text in the log', () => {
    const collected = textOf('איזה מידע נאסף');
    expect(collected).toContain('השיחה בפנייה');
    expect(collected).toContain('ההודעות שלכם, התשובות של התמיכה');
    expect(collected).toContain('ומתי פתחתם את הפנייה בפעם האחרונה');
    expect(collected).toContain('בשם "התמיכה", בלי שם של אדם');
    expect(collected).toContain('מי מהצוות כתב כל תשובה נשמר אצלנו לצורכי אבטחה, ואינו מוצג לכם');
    expect(collected).toContain('נרשם שנכתבה הודעה בפנייה, בלי הטקסט');
    // The conversation is asynchronous: no time of reply is promised anywhere (iron rule H1).
    const all = LEGAL_DOCUMENTS.privacy.content.sections
      .flatMap((section) => [...section.paragraphs, ...(section.bullets ?? [])])
      .join(' ');
    expect(all).not.toMatch(/תוך \d+ (שעות|שעה|דקות)/);
    expect(textOf('כמה זמן המידע נשמר')).toContain('יחד עם השיחה שבה');
  });
});

describe('the privacy policy and the numbers of a bot (iron rule L1)', () => {
  const collected = LEGAL_DOCUMENTS.privacy.content.sections
    .find((section) => section.heading === 'איזה מידע נאסף')
    ?.bullets?.join('\n');

  it('says what the numbers are made of, that they are not stored, and who sees them', () => {
    expect(collected).toContain('המספרים של הבוט');
    expect(collected).toContain('מהוראות שהבורסה אישרה');
    expect(collected).toContain(
      'סופרים גם כמה הוראות לא בוצעו, לא אושרו על ידי הבורסה או עדיין ממתינות',
    );
    expect(collected).toContain('והמספרים עצמם לא נשמרים: הם מחושבים מחדש בכל פעם');
    expect(collected).toContain('וגם למפעיל האתר ולמי שהמפעיל הסמיך');
  });

  it('says that every look of the operator is written to the security log, with who looked and at whom, and not the numbers', () => {
    expect(collected).toContain('נרשם ביומן האבטחה מי צפה ובחשבון של מי, בלי המספרים עצמם');
  });

  it('names the refused key beside the exchange that does not answer, as the two reasons an order waits', () => {
    expect(collected).toContain('או אם הבורסה דחתה את המפתח של הבוט');
    expect(collected).toContain('מה הסיבה (הבורסה לא עונה או המפתח נדחה)');
  });

  it('promises no gain and says nothing of an automatic bot against a manual one (iron rule H1)', () => {
    expect(collected).not.toMatch(/רווח|ירוו|תשוא/);
  });
});

describe('the policy and the conversation’s page (iron rules L1, L5)', () => {
  const policy = LEGAL_DOCUMENTS.privacy.content.sections
    .flatMap((section) => [...section.paragraphs, ...(section.bullets ?? [])])
    .join('\n');

  it('names the person’s page as the bar and the page call it: one constant, so a rename the policy does not follow fails here', () => {
    expect(policy).toContain(`"${MESSAGES_LINK}"`);
  });

  it('says what the notice under the reply box says: kept as long as the account, erased with it, seen by the operator only', () => {
    // The box's notice (L5) is a short form of the policy's retention and recipients; they must not drift apart.
    expect(PERSON_THREAD.keptNote).toContain('כל עוד החשבון קיים, ונמחקת יחד איתו');
    expect(policy).toContain('כל עוד החשבון קיים, ונמחקת יחד איתו');
    expect(PERSON_THREAD.keptNote).toContain('רק מפעיל האתר ומי שהוא הסמיך לטפל בפניות רואים אותה');
    expect(policy).toContain('הפניות נגישות למפעיל ולמי שהמפעיל הסמיך לטפל בהן');
  });

  it('ties the box’s limit to the shared constant, not a number of its own', () => {
    expect(PERSON_THREAD.hint).toContain(CONTACT_MESSAGE_MAX_LENGTH.toLocaleString('he-IL'));
  });
});

describe('the privacy policy and the second copy of the database (iron rules L1, L9, H1)', () => {
  const section = LEGAL_DOCUMENTS.privacy.content.sections.find(
    (candidate) => candidate.heading === 'עותקי גיבוי',
  );
  const backups = section?.paragraphs.join('\n') ?? '';
  const everything = LEGAL_DOCUMENTS.privacy.content.sections
    .flatMap((candidate) => [...candidate.paragraphs, ...(candidate.bullets ?? [])])
    .join('\n');

  it('has its own section, names where the copies are kept, and says the server cannot read them', () => {
    expect(section).toBeDefined();
    expect(backups).toContain('העותק מוצפן לפני שהוא יוצא מהשרת');
    expect(backups).toContain('ואינו יכול לקרוא אותו');
    expect(backups).toContain('Amazon S3');
    expect(backups).toContain('פרנקפורט שבגרמניה');
    expect(everything).toContain('אחסון עותקי הגיבוי המוצפנים (Amazon S3)');
  });

  it('says that an erased account stays in the copies made before it until they end, and how long that is', () => {
    // The 30 days are the lifecycle rule of the bucket (`docs/deploy.md`, 12b), the one place the number lives; the policy says "about".
    expect(backups).toContain('נמחקים אוטומטית כ-30 יום אחרי שנוצרו');
    expect(backups).toContain(
      'ממשיכים להכיל אותו, מוצפן, עד שהם נמחקים אוטומטית, כלומר עד כ-30 יום',
    );
    expect(everything).toContain('עותקי הגיבוי נשמרים כ-30 יום');
  });

  it('claims nothing that has not happened: no restore is said to have been tried, no guarantee of recovery', () => {
    expect(backups).not.toMatch(/נבדק|שוחזר|מובטח|מבטיח|בלי שום סיכון|אי אפשר לאבד/);
  });
});

describe('the draft notice', () => {
  const allText = (document: LegalDocument): string[] => {
    const { content } = LEGAL_DOCUMENTS[document];
    return [
      content.summary,
      ...content.sections.flatMap((s) => [s.heading, ...s.paragraphs, ...(s.bullets ?? [])]),
    ];
  };

  it.each(legalDocumentSchema.options)(
    'cannot be taken off the %s document while a placeholder is still in its text',
    (document) => {
      if (DRAFT_NOTICE !== null) return;
      expect(allText(document).filter((text) => /\[[^\]]*\]/.test(text))).toEqual([]);
    },
  );

  it('is there while the operator and the lawyer have things to fill in', () => {
    const placeholders = legalDocumentSchema.options
      .flatMap(allText)
      .filter((t) => /\[[^\]]*\]/.test(t));
    if (placeholders.length > 0) expect(DRAFT_NOTICE).not.toBeNull();
  });
});
