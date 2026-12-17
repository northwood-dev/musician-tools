import { Link } from 'react-router-dom';
import { plural } from '../utils/plural';

// Story 20.4: a brand-gradient tile for a curated Collection. Presentational only
// (no fetch) — reused by the /catalog rail and the empty-Songlist preview. The whole
// tile is one target via a stretched-link (absolute inset-0), so it's a single ≥44px
// click/tap area with an accessible name.
export type CollectionCardData = {
  uid: string;
  name: string;
  songCount: number;
};

export default function CollectionCard({ collection }: { collection: CollectionCardData }) {
  return (
    <div className="relative overflow-hidden rounded-lg bg-linear-to-br from-highlight-from to-highlight-to min-h-22 shadow-raised">
      {/* Scrim for text contrast over the gradient (both themes). */}
      <div className="absolute inset-0 bg-scrim" aria-hidden="true" />
      <div className="relative p-inside-lg flex h-full flex-col justify-between">
        <h3 className="font-semibold text-text-on-accent leading-tight line-clamp-2">{collection.name}</h3>
        <p className="mt-between-sm text-xs text-text-on-accent/80">
          {collection.songCount} {plural(collection.songCount, 'song')}
        </p>
      </div>
      {/* Stretched-link: covers the whole tile. */}
      <Link
        to={`/catalog/collections/${collection.uid}`}
        className="absolute inset-0 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-text-on-accent/80 rounded-lg"
        aria-label={`Open the ${collection.name} collection`}
      />
    </div>
  );
}
