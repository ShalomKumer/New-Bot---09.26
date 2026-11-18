import type { ChangeEvent } from 'react';
import { Link } from 'react-router';
import { CONTACT_TOPICS, CONTACT_VISITOR_MESSAGE_DAYS, type ContactTopic } from '@app/shared';
import { Button } from '../../dna/ui/buttons/Button.js';
import { inlineLinkClassName } from '../../dna/ui/buttons/buttonStyles.js';
import { Alert } from '../../dna/ui/feedback/Alert.js';
import { Input } from '../../dna/ui/fields/Input.js';
import { Select } from '../../dna/ui/fields/Select.js';
import { Textarea } from '../../dna/ui/fields/Textarea.js';
import { LegalLink } from '../../dna/form/LegalLink.js';
import { Num } from '../../dna/ui/Num.js';
import {
  CONTACT_FIELDS,
  CONTACT_LEAD,
  CONTACT_NOTICE,
  CONTACT_SECRET_NOTE,
} from '../../contact/content.js';
import { CONTACT_TOPIC_LABELS } from '../../lib/contactTopics.js';
import { ReplyAddress } from './ReplyAddress.js';
import type { ContactPageState } from './useContactPage.js';

/** What happens to the message, and where the whole story is: a visitor's is kept the days the database keeps it, an account's as long as the account. */
const Notice = ({ visitor }: { readonly visitor: boolean }) => (
  <p className="text-small text-muted">
    {visitor ? (
      <>
        {CONTACT_NOTICE.visitor.before}
        <Num>{CONTACT_VISITOR_MESSAGE_DAYS}</Num>
        {CONTACT_NOTICE.visitor.after}
      </>
    ) : (
      CONTACT_NOTICE.account
    )}
    {CONTACT_NOTICE.more}
    <LegalLink document="privacy">{CONTACT_NOTICE.policy}</LegalLink>.
  </p>
);

/**
 * The form of the contact page, inside the sign-in card (docs/design/help-contact.md, round 2): the sentence that points to the help page,
 * what not to write, then the fields - an address for a visitor, the account's address as a line for a signed-in person - the topic, the
 * text, the notice, and the one orange button. A mistake is a sentence under its field and the page puts focus on the first one; the
 * words of a refusal of the whole form are an alert above it. While it is sent the fields are held (`readOnly`, `aria-disabled`), never
 * `disabled`, so the focus stays where it was.
 */
/** What the form reads from the state of the page: named one by one, so that the form's ref and handlers are plain props to it. */
export type ContactFormProps = Pick<
  ContactPageState,
  | 'user'
  | 'email'
  | 'topic'
  | 'message'
  | 'errors'
  | 'formError'
  | 'submitting'
  | 'formRef'
  | 'handleSubmit'
  | 'setEmail'
  | 'setTopic'
  | 'setMessage'
  | 'clear'
>;

export const ContactForm = ({
  user,
  email,
  topic,
  message,
  errors,
  formError,
  submitting,
  formRef,
  handleSubmit,
  setEmail,
  setTopic,
  setMessage,
  clear,
}: ContactFormProps) => {
  return (
    <>
      <p>
        {CONTACT_LEAD.before}
        <Link to="/help" className={inlineLinkClassName}>
          {CONTACT_LEAD.link}
        </Link>
        {CONTACT_LEAD.after}
      </p>

      <Alert tone="info" silent>
        {CONTACT_SECRET_NOTE}
      </Alert>

      {formError !== undefined && <Alert tone="error">{formError}</Alert>}

      <form
        ref={formRef}
        noValidate
        onSubmit={handleSubmit}
        className="flex flex-col gap-(--sp-field)"
      >
        {user === null ? (
          <Input
            label={CONTACT_FIELDS.email}
            type="email"
            name="email"
            autoComplete="email"
            inputMode="email"
            autoCapitalize="none"
            spellCheck={false}
            value={email}
            onChange={(event: ChangeEvent<HTMLInputElement>) => {
              setEmail(event.target.value);
              clear('email');
            }}
            error={errors.email}
            hint={CONTACT_FIELDS.emailNote}
            readOnly={submitting}
          />
        ) : (
          <ReplyAddress user={user} />
        )}

        <Select
          label={CONTACT_FIELDS.topic}
          name="topic"
          value={topic}
          onChange={(event: ChangeEvent<HTMLSelectElement>) => {
            setTopic(event.target.value);
            clear('topic');
          }}
          error={errors.topic}
          locked={submitting}
        >
          <option value="">{CONTACT_FIELDS.topicPrompt}</option>
          {CONTACT_TOPICS.map((value: ContactTopic) => (
            <option key={value} value={value}>
              {CONTACT_TOPIC_LABELS[value]}
            </option>
          ))}
        </Select>

        <Textarea
          label={CONTACT_FIELDS.message}
          name="message"
          rows={7}
          value={message}
          onChange={(event: ChangeEvent<HTMLTextAreaElement>) => {
            setMessage(event.target.value);
            clear('message');
          }}
          error={errors.message}
          hint={CONTACT_FIELDS.messageHint}
          readOnly={submitting}
        />

        <Notice visitor={user === null} />

        <Button type="submit" loading={submitting} className="w-full">
          {CONTACT_FIELDS.submit}
        </Button>
      </form>
    </>
  );
};
