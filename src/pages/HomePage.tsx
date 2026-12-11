import { Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';

// The home page (`/`): a greeting for a signed-in user, the sign-in actions for a visitor.
export default function HomePage() {
  const { isAuthenticated, user } = useAuth();

  return (
    <div className="flex-1 bg-app flex items-center justify-center px-gutter">
      <div className="max-w-2xl w-full text-center space-y-between-xl">
        {isAuthenticated && user ? (
          <div className="space-y-between-xl">
            <h1 className="text-3xl font-semibold text-gradient">Hello, {user.name}!</h1>
            <p className="text-2xl text-text-muted">
              What will you practice today?
            </p>
          </div>
        ) : (
          <div className="space-y-between-lg">
            <div className="flex justify-center">
              <div className="w-20 h-20 rounded-lg bg-linear-to-br from-brand-mark-from to-brand-mark-to flex items-center justify-center">
                <span className="text-text-on-accent font-semibold text-3xl">♪</span>
              </div>
            </div>
            <h1 className="text-3xl font-semibold text-gradient">Musician Tools</h1>
            <p className="text-xl text-text-muted">
              Practice management for musicians. Track your songs, tempos, keys, and progress.
            </p>
            {/* Sign-in actions live here (not in the header) so the mobile header
                stays uncluttered for signed-out visitors. */}
            <div className="flex flex-wrap items-center justify-center gap-between-md pt-between-lg">
              <Link to="/register" className="btn-primary">
                Create account
              </Link>
              <Link to="/login" className="btn-secondary">
                Sign in
              </Link>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
