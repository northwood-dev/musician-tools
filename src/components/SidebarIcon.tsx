// The sidebar icon (#289): a panel with its left column, the standard "show / hide the sidebar"
// mark (macOS, VS Code, Notion). One icon for both the Songlist sidebar's collapse and expand
// buttons, which sit at the same place; no arrow, so it doesn't argue with the chevrons of the
// collapsible rows below it. Decorative: the button's label says what it does.
export function SidebarIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" className="h-4.5 w-4.5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.6">
      <rect x="3" y="4" width="14" height="12" rx="2.5" />
      <path d="M8 4v12" />
    </svg>
  );
}
