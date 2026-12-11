import { useState } from 'react';
import type React from 'react';
import { CATALOG_PLATFORMS, isPlatformLink, linkName, songlistLinkError, type CatalogPlatform, type StreamingLink } from '../utils/streamingLinks';
import { Chip } from './Chip';
import { CloseButton } from './CloseButton';
import { Field } from './Field';

type Props = {
  links: StreamingLink[];
  onChange: (links: StreamingLink[]) => void;
  disabled?: boolean;
  /** "songlist": a free list of links. "catalog": the three official platform fields. */
  mode?: 'songlist' | 'catalog';
};

// The caption over a group of fields (not a field's own label: each field names itself).
const GROUP_CAPTION = 'block text-sm font-medium text-text-muted mb-between-sm';

// The streaming links of a song (#35), in one of two modes.
export function StreamingLinksEditor({ mode = 'songlist', ...props }: Props) {
  return mode === 'catalog' ? <CatalogLinkFields {...props} /> : <SonglistLinks {...props} />;
}

// Catalog mode (#109): one field per platform. A valid track link (or an empty field) is
// saved at once; anything else stays in the field with a message and is never saved.
function CatalogLinkFields({ links, onChange, disabled = false }: Omit<Props, 'mode'>) {
  const [drafts, setDrafts] = useState<Partial<Record<CatalogPlatform, string>>>({});

  const change = (platform: CatalogPlatform, value: string) => {
    const url = value.trim();
    if (url && !isPlatformLink(platform, url)) {
      setDrafts(prev => ({ ...prev, [platform]: value }));
      return;
    }
    setDrafts(prev => {
      const next = { ...prev };
      delete next[platform];
      return next;
    });
    const byPlatform = new Map(links.map(l => [l.label, l]));
    if (url) byPlatform.set(platform, { label: platform, url });
    else byPlatform.delete(platform);
    onChange(CATALOG_PLATFORMS.flatMap(p => byPlatform.get(p) ?? []));
  };

  return (
    <div className="space-y-between-md">
      <span className={GROUP_CAPTION}>Streaming links</span>
      {CATALOG_PLATFORMS.map(platform => {
        const draft = drafts[platform];
        const saved = links.find(l => l.label === platform)?.url ?? '';
        return (
          <Field
            key={platform}
            label={`${platform} link`}
            error={draft !== undefined && `Not a ${platform} track link${saved ? ': the saved link is kept' : ''}`}
          >
            {control => (
              <input
                {...control}
                type="url"
                className="input-base"
                placeholder={`A ${platform} track link`}
                value={draft ?? saved}
                onChange={(e) => change(platform, e.target.value)}
                disabled={disabled}
              />
            )}
          </Field>
        );
      })}
    </div>
  );
}

// Songlist mode (#108): a free list, added by pasting a URL with an optional label, removed
// with ✕ (no edit in place).
function SonglistLinks({ links, onChange, disabled = false }: Omit<Props, 'mode'>) {
  const [url, setUrl] = useState('');
  const [label, setLabel] = useState('');
  const [error, setError] = useState<string | null>(null);

  const add = () => {
    const trimmedUrl = url.trim();
    const trimmedLabel = label.trim();
    if (!trimmedUrl) return;
    const problem = songlistLinkError(trimmedUrl, trimmedLabel, links.filter(l => l.source !== 'catalog').length);
    if (problem) {
      setError(problem);
      return;
    }
    onChange([...links, trimmedLabel ? { url: trimmedUrl, label: trimmedLabel } : { url: trimmedUrl }]);
    setUrl('');
    setLabel('');
    setError(null);
  };

  // Enter adds the link instead of submitting the song form.
  const addOnEnter = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') { e.preventDefault(); add(); }
  };

  // The Catalog's official links first (#110), then the user's own, each group in its order.
  const shown = [...links.filter(l => l.source === 'catalog'), ...links.filter(l => l.source !== 'catalog')];

  return (
    <div>
      <span className={GROUP_CAPTION}>Listen</span>
      {links.length > 0 && (
        <div className="flex flex-wrap gap-between-sm mb-between-sm">
          {shown.map((link) => (
            <Chip key={`streaming-link-${link.url}-${link.label ?? ''}-${link.source ?? ''}`}>
              {link.source === 'catalog' && (
                <span className="rounded bg-accent px-inside-sm text-[10px] font-medium uppercase tracking-wide text-text-on-accent" title="Official link from the Catalog">Catalog</span>
              )}
              <a href={link.url} target="_blank" rel="noopener noreferrer" className="hover:underline truncate max-w-[20rem]" title={link.url}>
                {linkName(link)}
              </a>
              <CloseButton
                label={`Remove ${linkName(link)} link`}
                onClick={() => onChange(links.filter(l => l !== link))}
                disabled={disabled}
                tone="inherit"
                className="-my-between-xs -mr-between-sm"
              />
            </Chip>
          ))}
        </div>
      )}
      <div className="flex flex-col sm:flex-row gap-between-sm">
        <input
          type="url"
          aria-label="Link URL"
          placeholder="https://…"
          className="input-base flex-1"
          value={url}
          onChange={(e) => { setUrl(e.target.value); setError(null); }}
          onKeyDown={addOnEnter}
          disabled={disabled}
        />
        <input
          type="text"
          aria-label="Link label (optional)"
          placeholder="Label (optional)"
          className="input-base sm:w-40"
          value={label}
          onChange={(e) => { setLabel(e.target.value); setError(null); }}
          onKeyDown={addOnEnter}
          disabled={disabled}
        />
        <button
          type="button"
          className="btn-primary justify-center"
          onClick={add}
          disabled={disabled}
        >
          Add link
        </button>
      </div>
      {error && <p role="alert" className="mt-between-xs text-sm text-danger">{error}</p>}
    </div>
  );
}
