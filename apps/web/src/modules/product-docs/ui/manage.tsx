'use client';

import {
  Button,
  Field,
  Input,
  Label,
  Link,
  MessageBar,
  MessageBarBody,
  Radio,
  RadioGroup,
  makeStyles,
  tokens,
  typographyStyles,
} from '@fluentui/react-components';
import { useRouter } from 'next/navigation';
import { useState, useTransition, type SubmitEvent } from 'react';
import { browserProductDocs } from '../client/product-docs';
import {
  ADD_PROBLEM_MESSAGES,
  DOCUMENT_LANGUAGES,
  LANGUAGE_NAMES,
  documentPath,
  parseLanguage,
  versionPath,
  type DocumentLanguage,
  type ProductDocumentVersion,
} from '../domain/document';

const useStyles = makeStyles({
  page: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXL, maxWidth: '760px' },
  title: { ...typographyStyles.title2, margin: 0 },
  section: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
  heading: { ...typographyStyles.subtitle1, margin: 0 },
  subheading: { ...typographyStyles.body1Strong, margin: 0 },
  form: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: tokens.fontSizeBase300 },
  cell: {
    textAlign: 'start',
    padding: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalS}`,
    borderBottom: `${tokens.strokeWidthThin} solid ${tokens.colorNeutralStroke2}`,
  },
  muted: { color: tokens.colorNeutralForeground3 },
  file: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXS },
  links: { margin: 0, paddingInlineStart: tokens.spacingHorizontalXXL },
});

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'UTC' }) + ' UTC';

/**
 * `/product/documents` for a super-admin (ADR-0048, ADR-0049), inside the console (#516), which draws the page around
 * it: the public addresses of the document in Persian and English, an upload of a new version in either language as
 * an HTML file, and each language's versions, newest first. Versions are never changed or deleted, only added. Each
 * version opens in a new tab, as the sandboxed document is a whole page of its own.
 */
export function ProductDocsManage({
  versions,
}: {
  versions: Readonly<Record<DocumentLanguage, readonly ProductDocumentVersion[]>>;
}) {
  const s = useStyles();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<{ tone: 'error' | 'success'; text: string } | null>(null);
  const [language, setLanguage] = useState<DocumentLanguage>('fa');
  const [title, setTitle] = useState('');

  function onSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = event.currentTarget.elements.namedItem('file');
    const fileInput = input instanceof HTMLInputElement ? input : null;
    const file = fileInput?.files?.[0];
    startTransition(async () => {
      const html = file ? await file.text() : '';
      const result = await browserProductDocs.addVersion({ language, title, html });
      if (result.ok) {
        const name = LANGUAGE_NAMES[result.language];
        setMessage({ tone: 'success', text: `Saved “${result.version.title}” as the current ${name} version.` });
        // The title and the file are cleared; the language stays, for the next version in the same language.
        setTitle('');
        if (fileInput) fileInput.value = '';
        router.refresh();
      } else {
        setMessage({ tone: 'error', text: ADD_PROBLEM_MESSAGES[result.problem] });
      }
    });
  }

  return (
    <div className={s.page}>
      <h1 className={s.title}>Product document</h1>
      <section className={s.section} aria-labelledby="public-heading">
        <h2 id="public-heading" className={s.heading}>
          Public addresses
        </h2>
        <p>
          The newest version of each language is public: anyone with the link can open it, without signing in. Search
          engines don’t index it. Only you see the older versions and the <em>Versions</em> link.
        </p>
        <ul className={s.links}>
          {DOCUMENT_LANGUAGES.map((language) => (
            <li key={language}>
              {LANGUAGE_NAMES[language]}:{' '}
              <Link href={documentPath(language)} target="_blank" rel="noopener">
                {documentPath(language)}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className={s.section} aria-labelledby="upload-heading">
        <h2 id="upload-heading" className={s.heading}>
          Upload a new version
        </h2>
        <form className={s.form} onSubmit={onSubmit}>
          <Field label="Language" required>
            <RadioGroup
              name="language"
              value={language}
              layout="horizontal"
              onChange={(_, data) => setLanguage(parseLanguage(data.value) ?? 'fa')}
            >
              {DOCUMENT_LANGUAGES.map((language) => (
                <Radio key={language} value={language} label={LANGUAGE_NAMES[language]} />
              ))}
            </RadioGroup>
          </Field>
          <Field label="Title" required>
            <Input
              id="product-doc-title"
              name="title"
              maxLength={200}
              required
              value={title}
              onChange={(_, data) => setTitle(data.value)}
            />
          </Field>
          <div className={s.file}>
            <Label htmlFor="product-doc-file" required>
              HTML file
            </Label>
            <input
              id="product-doc-file"
              name="file"
              type="file"
              accept=".html,.htm,text/html"
              required
              aria-describedby="product-doc-file-hint"
            />
            <span id="product-doc-file-hint" className={s.muted}>
              A whole page, up to 900 KB. It becomes the current version of its language, public at once.
            </span>
          </div>
          <div>
            <Button type="submit" appearance="primary" disabled={pending}>
              {pending ? 'Saving…' : 'Save version'}
            </Button>
          </div>
          {message && (
            <MessageBar
              intent={message.tone}
              role={message.tone === 'error' ? 'alert' : 'status'}
              aria-labelledby={undefined}
            >
              <MessageBarBody>{message.text}</MessageBarBody>
            </MessageBar>
          )}
        </form>
      </section>

      <section className={s.section} aria-labelledby="versions-heading">
        <h2 id="versions-heading" className={s.heading}>
          Versions
        </h2>
        {DOCUMENT_LANGUAGES.map((language) => (
          <VersionList key={language} language={language} versions={versions[language]} />
        ))}
      </section>
    </div>
  );
}

/** One language's versions, newest first: the first is current, and opens at the language's public address. */
function VersionList({
  language,
  versions,
}: {
  language: DocumentLanguage;
  versions: readonly ProductDocumentVersion[];
}) {
  const s = useStyles();
  const name = LANGUAGE_NAMES[language];
  const headingId = `versions-${language}`;
  return (
    <div className={s.section}>
      <h3 id={headingId} className={s.subheading}>
        {name}
      </h3>
      {versions.length === 0 ? (
        <p className={s.muted}>No {name} version yet.</p>
      ) : (
        <table className={s.table} aria-labelledby={headingId}>
          <thead>
            <tr>
              <th className={s.cell}>Title</th>
              <th className={s.cell}>Saved</th>
              <th className={s.cell}>Open</th>
            </tr>
          </thead>
          <tbody>
            {versions.map((version, index) => (
              <tr key={version.id}>
                <td className={s.cell}>
                  <span dir="auto">{version.title}</span>
                  {index === 0 && <span className={s.muted}> · current</span>}
                </td>
                <td className={s.cell}>{when(version.createdAt)}</td>
                <td className={s.cell}>
                  <Link
                    href={index === 0 ? documentPath(language) : versionPath(version.id)}
                    target="_blank"
                    rel="noopener"
                  >
                    Open
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
