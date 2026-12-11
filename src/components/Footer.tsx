function Footer({ onShowShortcuts }: { onShowShortcuts?: () => void } = {}) {
  // From package.json via Vite's define (vite.config.ts). The typeof guard keeps
  // it safe under Jest, where the build-time constant isn't defined.
  const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';

  return (
    <footer className="bg-linear-to-t from-inverse to-inverse-to text-text-on-inverse border-t border-inverse-border">
      <div className="max-w-7xl mx-auto px-gutter py-section">
        <div className="flex flex-col items-center text-center space-y-between-lg">
          <div className="flex items-center gap-between-md">
            <div className="w-10 h-10 rounded-lg bg-linear-to-br from-brand-mark-from to-brand-mark-to flex items-center justify-center shadow-overlay">
              <span className="text-text-on-accent font-semibold text-xl">♪</span>
            </div>
            <div className="text-left">
              <div className="text-lg font-semibold">Musician Tools</div>
              <div className="text-xs text-text-on-inverse-muted">Practice with intention</div>
            </div>
          </div>

          <p className="text-sm text-text-on-inverse-muted max-w-md">
            Track your songs, instruments, and progress in one clean workspace.
          </p>

          <div className="divider-line border-inverse-border w-full max-w-xs" />

          <div className="flex flex-col sm:flex-row items-center gap-between-lg text-xs text-text-on-inverse-muted">
            <span>v{appVersion}</span>
            {onShowShortcuts && (
              <>
                <span className="hidden sm:inline">•</span>
                {/* #187: the Keyboard shortcuts help, for those who don't know "?" */}
                {/* The footer is a dark band in both themes (the inverse tokens), where btn-link's
                    accent-text is too dark, so the link takes the footer's light grey (btn-link-inherit). */}
                <button type="button" className="btn-link btn-link-inherit" onClick={onShowShortcuts}>Keyboard shortcuts</button>
              </>
            )}
            <span className="hidden sm:inline">•</span>
            <span className="inline-flex items-center gap-between-xs flex-wrap justify-center">
              <span>Made with ❤️ by</span>
              <a
                href="https://github.com/northwood-dev"
                target="_blank"
                rel="noreferrer"
                className="font-medium text-accent-on-inverse hover:text-accent-on-inverse-hover underline-offset-2 hover:underline motion-safe:transition-colors whitespace-nowrap"
              >
                northwood.dev
              </a>
            </span>
          </div>
        </div>
      </div>
    </footer>
  );
}

export default Footer;
