// The selection bar's main action on the Catalog and a collection page (#363): add the ticked
// rows to my songlist. "Add selected to my songlist" (each row already says "Add to my
// songlist"); in a narrow bar (below --container-bar-wide: a phone) "Add selected", its name
// staying whole — as the Songlist's "Played on Guitar".
export function AddSelectedButton({ onClick, disabled }: { onClick: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      className="btn-primary whitespace-nowrap"
      aria-label="Add selected to my songlist"
      onClick={onClick}
      disabled={disabled}
    >
      <span className="@bar-wide:hidden">Add selected</span>
      <span className="hidden @bar-wide:inline">Add selected to my songlist</span>
    </button>
  );
}
