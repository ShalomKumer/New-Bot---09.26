import { screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { CURRENT_LEGAL_VERSIONS, legalDocumentSchema } from '@app/shared';
import { LEGAL_DOCUMENTS } from '../../legal/documents.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { LegalDocumentPage } from './LegalDocumentPage.js';

const renderDocument = (document: 'terms' | 'privacy' | 'risk', client = createFakeAuthClient()) =>
  renderApp(
    <Routes>
      <Route path="/legal/:document" element={<LegalDocumentPage document={document} />} />
    </Routes>,
    { route: `/legal/${document}`, client },
  );

const document_title = () => globalThis.document.title;

describe.each(legalDocumentSchema.options)('LegalDocumentPage - %s', (document) => {
  it('shows the title as the one heading, and every section under its own heading with its number', () => {
    renderDocument(document);

    const { content } = LEGAL_DOCUMENTS[document];
    expect(screen.getByRole('heading', { level: 1, name: content.title })).toBeInTheDocument();
    for (const [index, section] of content.sections.entries()) {
      expect(
        screen.getByRole('heading', { level: 2, name: `${index + 1} ${section.heading}` }),
      ).toBeInTheDocument();
    }
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(content.sections.length);
  });

  it('shows every word of the text: every paragraph and every item of a list', () => {
    const { container } = renderDocument(document);

    const shown = container.querySelector('article')?.textContent ?? '';
    const { content } = LEGAL_DOCUMENTS[document];
    for (const section of content.sections) {
      for (const text of [...section.paragraphs, ...(section.bullets ?? [])]) {
        expect(shown).toContain(text);
      }
    }
  });

  it('has an index with a link to every section', () => {
    renderDocument(document);

    const { content } = LEGAL_DOCUMENTS[document];
    const links = within(screen.getByRole('navigation', { name: 'תוכן העניינים' })).getAllByRole(
      'link',
    );
    expect(links).toHaveLength(content.sections.length);
    expect(links.map((link) => link.getAttribute('href'))).toEqual(
      content.sections.map((_, index) => `#section-${index + 1}`),
    );
  });

  it('says it is a draft for a lawyer to check', () => {
    renderDocument(document);

    expect(screen.getByRole('status')).toHaveTextContent('טיוטה לבדיקת עורך דין');
  });

  it('marks the blanks of the draft, and only the brackets of a blank', () => {
    const { container } = renderDocument(document);

    const marks = [...container.querySelectorAll('mark')].map((mark) => mark.textContent ?? '');
    expect(marks.every((text) => /^\[[^[\]]*\]$/.test(text))).toBe(true);
    // The terms and the privacy policy have the operator's details to fill; the risk disclosure has none.
    expect(marks.length > 0).toBe(document !== 'risk');
  });

  it('says which version it is, as a date a person can read', () => {
    renderDocument(document);

    // Written out per document, not computed: the point is the words a person reads. A text that moves to a
    // new version moves its date here too.
    const readable: Record<typeof document, string> = {
      terms: '10 באוקטובר 2026',
      privacy: '15 באוקטובר 2026',
      risk: '10 באוקטובר 2026',
    };
    const time = screen.getByText(readable[document]);
    expect(time.tagName).toBe('TIME');
    expect(time).toHaveAttribute('dateTime', CURRENT_LEGAL_VERSIONS[document]);
  });

  it('has no character on it: a page of law', () => {
    const { container } = renderDocument(document);

    expect(container.querySelector('[data-mood]')).toBeNull();
  });

  it('puts the title in the tab, and is open to a visitor and to a signed-in account alike', async () => {
    const signedIn = createFakeAuthClient();
    signedIn.me.mockResolvedValue(sampleUser({ legalPending: ['terms', 'privacy'] }));

    renderDocument(document, signedIn);

    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(document_title()).toContain(LEGAL_DOCUMENTS[document].content.title);
  });
});

describe('LegalDocumentPage - the risk disclosure', () => {
  it('has its summary as the serious zone’s note, with every word of it', () => {
    renderDocument('risk');

    expect(screen.getByRole('note')).toHaveTextContent(LEGAL_DOCUMENTS.risk.content.summary);
  });

  it('is the only one that does: the terms and the privacy policy have the summary as plain words', () => {
    renderDocument('terms');

    expect(screen.queryByRole('note')).not.toBeInTheDocument();
    expect(screen.getByText(LEGAL_DOCUMENTS.terms.content.summary)).toBeInTheDocument();
  });
});
