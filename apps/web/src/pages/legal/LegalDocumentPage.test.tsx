import { render, screen, within } from '@testing-library/react';
import { Route, Routes } from 'react-router';
import { describe, expect, it } from 'vitest';
import { CURRENT_LEGAL_VERSIONS, legalDocumentSchema } from '@app/shared';
import { LEGAL_DOCUMENTS } from '../../legal/documents.js';
import { createFakeAuthClient, sampleUser } from '../../test/fakeAuthClient.js';
import { renderApp } from '../../test/render.js';
import { LegalDocumentPage, LegalSections } from './LegalDocumentPage.js';

const renderDocument = (document: 'terms' | 'privacy' | 'risk', client = createFakeAuthClient()) =>
  renderApp(
    <Routes>
      <Route path="/legal/:document" element={<LegalDocumentPage document={document} />} />
    </Routes>,
    { route: `/legal/${document}`, client },
  );

describe.each(legalDocumentSchema.options)('LegalDocumentPage - %s', (document) => {
  it('shows the title as the one heading, and every section under its own heading', () => {
    renderDocument(document);

    const { content } = LEGAL_DOCUMENTS[document];
    expect(screen.getByRole('heading', { level: 1, name: content.title })).toBeInTheDocument();
    for (const section of content.sections) {
      expect(screen.getByRole('heading', { level: 2, name: section.heading })).toBeInTheDocument();
    }
    expect(screen.getByText(content.summary)).toBeInTheDocument();
  });

  it('says it is a draft for a lawyer to check', () => {
    renderDocument(document);

    expect(screen.getByRole('status')).toHaveTextContent('טיוטה לבדיקת עורך דין');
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

  it('puts the title in the tab, and is open to a visitor and to a signed-in account alike', async () => {
    const signedIn = createFakeAuthClient();
    signedIn.me.mockResolvedValue(sampleUser({ legalPending: ['terms', 'privacy'] }));

    renderDocument(document, signedIn);

    expect(await screen.findByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(document_title()).toContain(LEGAL_DOCUMENTS[document].content.title);
  });
});

const document_title = () => globalThis.document.title;

describe('LegalSections', () => {
  it('renders a list inside its own section, after the paragraphs, and a section without one as text only', () => {
    render(
      <LegalSections
        sections={[
          { heading: 'ראשון', paragraphs: ['פסקה א', 'פסקה ב'], bullets: ['סעיף 1', 'סעיף 2'] },
          { heading: 'שני', paragraphs: ['פסקה ג'] },
        ]}
      />,
    );

    const first = screen.getByRole('heading', { level: 2, name: 'ראשון' })
      .parentElement as HTMLElement;
    expect(
      within(first)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['סעיף 1', 'סעיף 2']);
    expect(
      within(first).getByText('פסקה ב').compareDocumentPosition(within(first).getByRole('list')),
    ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    const second = screen.getByRole('heading', { level: 2, name: 'שני' })
      .parentElement as HTMLElement;
    expect(within(second).queryByRole('list')).toBeNull();
    // Sections are headings, not landmarks.
    expect(screen.queryAllByRole('region')).toHaveLength(0);
  });
});
