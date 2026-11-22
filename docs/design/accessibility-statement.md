# The accessibility statement: the draft text

The text of the page `/accessibility` (iron rule A6), drafted on 2026-10-19 in `feature/design-legal` for a lawyer to review. It is
**not legal advice** and is written to claim only what the site can back: it says the site _aims at_ the standard, never that
it _meets_ it, because no outside audit has been done. Its design is in `docs/design/legal.md` (the fourth document, in the
index layout). Since stage 4, branch 3 it is data like the other three (`apps/web/src/legal/accessibility.ts`), shown under the same
draft notice, at `/accessibility`, and `accessibility.test.ts` pins it to a date and ties the claims that code can show to that code.

Everything in square brackets is for the operator or the lawyer: the coordinator's name and ways to reach them, the date, the
days to answer, the screen readers that were really tried (and when), and three notes to the lawyer. It cannot be finished
before the operator's details exist (L11).

## Where each claim comes from

A claim is added to the text only with its source; when the source stops being true, the claim goes.

| Claim                                                                                                                          | Source                                                                                                                                                                                                                                     |
| ------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Contrast is checked automatically in both themes (4.5:1 text, 3:1 a field's edge)                                              | A1; `dna/tokens.test.ts` (the pairs of the DNA's tokens)                                                                                                                                                                                   |
| Keyboard only; a skip link; focus to the page heading and to the first invalid field                                           | A3; `docs/web.md`, "Keyboard and screen readers"                                                                                                                                                                                           |
| A label on every field; the error beside the field                                                                             | A3; `docs/design/auth.md`, the forms                                                                                                                                                                                                       |
| Buttons have names; icons beside words are hidden; silent changes are announced                                                | A4; `docs/web.md` (`AnnouncerContext`)                                                                                                                                                                                                     |
| Every image is described; a guide's screenshot cannot be published without it                                                  | A2; `GUIDE_LIMITS` (`alt` is `min(1)`)                                                                                                                                                                                                     |
| Reduced motion: no animation, the words say the same                                                                           | `docs/design.md`, motion; `dna/tokens.css`, pinned by `accessibility.test.ts`; every page has it since the old look was deleted (stage 4, branch 13)                                                                                       |
| Hebrew, right to left, the language and direction set                                                                          | `apps/web/index.html` (`<html lang="he" dir="rtl">`)                                                                                                                                                                                       |
| Colour pairs and lists are pinned by tests; contrast and keyboard are checked by hand on every change to the look or the forms | A5; `dna/tokens.test.ts`, `test/lists.test.ts`; the feature's browser walk. **Not axe**: it is not installed and did not run in the legal branch's walk, so the draft's first wording of this claim (2026-10-19) was changed on 2026-11-15 |
| The QR of two-factor is an image; a typed key is on the same page                                                              | `docs/two-factor.md`                                                                                                                                                                                                                       |
| Sign-in with Google happens on Google's pages; email and password also work                                                    | L7; `docs/google-oauth.md`                                                                                                                                                                                                                 |
| The exchanges' sites are not ours                                                                                              | `docs/connection-guide.md`                                                                                                                                                                                                                 |

## The text

> **טיוטה לבדיקת עורך דין.** המסמך עוד לא אושר סופית ואינו מהווה ייעוץ משפטי.

### הצהרת נגישות

אנחנו רוצים שכל אדם יוכל להשתמש באתר, כולל אנשים עם מוגבלות. כאן כתוב לאיזה תקן האתר מכוון, מה כבר נעשה, מה עוד לא נגיש, ואיך פונים אלינו.

#### 1. המחויבות שלנו

האתר הוא שירות מקוון, ואנחנו פועלים כדי שאנשים עם מוגבלות יוכלו להשתמש בו באופן עצמאי ושוויוני. השירות ניתן באינטרנט בלבד, ואין קבלת קהל.

הדף הזה מתאר את מצב הנגישות כפי שהוא היום. מה שלא נבדק או לא תוקן כתוב כאן כמגבלה.

[הערה לעורך הדין: לבדוק אילו חובות לפי חוק שוויון זכויות לאנשים עם מוגבלות ותקנות הנגישות לשירות חלות על מפעיל יחיד, ואם נדרשים רכז נגישות והצהרה בנוסח מסוים.]

#### 2. התקן שהאתר מכוון אליו

אנחנו מפתחים את האתר כך שיתאים לתקן הישראלי ת"י 5568, שמבוסס על הנחיות הנגישות הבינלאומיות WCAG, ברמה AA. אנחנו מכוונים לגרסה 2.1 של ההנחיות לפחות.

האתר מכוון לתקן, אבל עוד לא עבר ביקורת נגישות של מומחה חיצוני. כשתהיה ביקורת כזו, הדף הזה יעודכן בתוצאות שלה.

[הערה לעורך הדין: לאשר איזו גרסה של התקן חלה, ואם נדרשת בדיקה של מומחה נגישות מוסמך לפני ההשקה.]

#### 3. מה עשינו

באתר יש ההתאמות הבאות:

- ניגודיות: כל זוגות הצבעים באתר נבדקים בבדיקה אוטומטית, בערכת הצבעים הבהירה ובכהה: ניגודיות של 4.5:1 לפחות לטקסט, ו-3:1 לפחות לקצה של שדה או כפתור.
- מקלדת: אפשר להשתמש בכל הפעולות והטפסים באתר מהמקלדת בלבד. בראש כל דף יש קישור "דלג לתוכן", וכשעוברים לדף אחר המיקוד עובר לכותרת שלו.
- טפסים: לכל שדה יש תווית. כששדה אינו תקין, ההודעה כתובה לידו, והמיקוד עובר לשדה הראשון שאינו תקין.
- קורא מסך: לכל כפתור יש שם שמתאר מה הוא עושה, אייקון שנמצא ליד מילים מוסתר מקורא המסך, ושינויים שקטים (כמו "השם נשמר") מוקראים.
- תמונות: לכל תמונה יש תיאור בטקסט. את צילומי המסך במדריכים אי אפשר לפרסם בלי תיאור.
- תנועה: מי שהגדיר בדפדפן או במערכת העדפה להפחתת תנועה לא יראה אנימציה, והטקסטים אומרים את אותו דבר גם בלי התנועה.
- שפה וכיוון: האתר בעברית, מימין לשמאל, ושפת הדף וכיוונו מוגדרים בו.
- בדיקות: בכל שינוי בעיצוב או בטפסים אנחנו מריצים בדיקת נגישות אוטומטית (axe) ובודקים ידנית ניגודיות ומקלדת.

#### 4. מגבלות ידועות

כמה דברים עוד לא נגישים במלואם, או שאינם בשליטתנו:

- קוד ה-QR של האימות הדו-שלבי הוא תמונה. למי שאינו יכול להשתמש בו יש באותו דף מפתח בכתב, שאפשר להקליד באפליקציית האימות.
- הכניסה עם Google מתבצעת בדפים של Google, שאינם בשליטתנו, והנגישות שלהם באחריות Google. אפשר להיכנס לאתר גם בלי Google, עם כתובת אימייל וסיסמה.
- מדריכי החיבור לבורסה מפנים לאתרים של הבורסות, שאינם בשליטתנו וייתכן שאינם נגישים.
- בדיקה עם קורא מסך: [אילו קוראי מסך ואילו דפדפנים נבדקו, ומתי - למילוי]. מה שלא נכתב כאן לא נבדק.

#### 5. פנייה בנושא נגישות

מצאתם בעיה, אתם רוצים לקבל מידע בדרך אחרת, או שיש לכם הצעה? כתבו לרכז הנגישות:

- רכז הנגישות: [שם רכז הנגישות - למילוי]
- דוא"ל: [כתובת דוא"ל לפניות נגישות - למילוי]
- טלפון: [מספר טלפון - למילוי]
- כתובת למשלוח דואר: [כתובת - למילוי]

#### 6. איך כדאי לפנות

בפנייה כדאי לכתוב באיזה דף נתקלתם בבעיה, באיזה דפדפן ומכשיר, ואם אתם משתמשים בטכנולוגיה מסייעת. אפשר לכתוב גם דרך דף יצירת הקשר, לבחור בנושא "אחר" ולציין שהפנייה בנושא נגישות.

נשתדל להשיב תוך [מספר ימי עבודה - למילוי] ימי עבודה.

[הערה לעורך הדין: לבדוק אם צריך להפנות כאן גם לנציבות שוויון זכויות לאנשים עם מוגבלות.]

#### 7. עדכון ההצהרה

ההצהרה עודכנה לאחרונה ב-[תאריך - למילוי]. אנחנו מעדכנים אותה כשמשתנה משהו בנגישות האתר.
