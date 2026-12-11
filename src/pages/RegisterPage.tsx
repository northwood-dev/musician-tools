import React, { useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../contexts/AuthContext';
import { verificationService } from '../services/verificationService';
import { RateLimitError } from '../services/rateLimit';
import { FormError } from '../components/FormError';
import { Notice } from '../components/Notice';
import { Field } from '../components/Field';

function RegisterPage() {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [error, setError] = useState<string | null>(null);
  // Bumped on each submit, passed to FormError as `attempt`: a client-side mistake made
  // twice is announced twice (#27).
  const [attempt, setAttempt] = useState(0);
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const { register } = useAuth();
  const navigate = useNavigate();

  const handleResend = async () => {
    setResendMessage(null);
    try {
      setResending(true);
      await verificationService.resend(formData.email);
      setResendMessage('Verification email sent — check your inbox.');
    } catch (err) {
      // The resend endpoint is rate-limited (story 7.4) — surface the clear "too
      // many attempts" copy instead of the generic fallback (story 15.1).
      setResendMessage(err instanceof RateLimitError ? err.message : 'Could not send right now, please try again later.');
    } finally {
      setResending(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData({ ...formData, [name]: value });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setAttempt(n => n + 1);

    if (formData.password !== formData.confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    // Mirror the server rule (story 7.7): password must be at least 10 characters.
    if (formData.password.length < 10) {
      setError('Password must be at least 10 characters');
      return;
    }

    try {
      setLoading(true);
      const result = await register(formData.name, formData.email, formData.password);
      // New email → logged in, go to the app. Existing email → generic 'pending'
      // result (the real owner was emailed); show a neutral screen that never
      // reveals whether the email already exists (anti-enumeration).
      if (result.status === 'created') {
        navigate('/songs');
      } else {
        setSubmitted(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-app flex items-center justify-center px-gutter py-section">
      <div className="w-full max-w-md space-y-between-xl">
        {/* Logo & Header */}
        <div className="text-center space-y-between-lg">
          <Link to="/" className="flex justify-center">
            <div className="w-16 h-16 rounded-lg bg-linear-to-br from-brand-mark-from to-brand-mark-to flex items-center justify-center">
              <span className="text-text-on-accent font-semibold text-2xl">♪</span>
            </div>
          </Link>
          <div>
            <h1 className="text-3xl font-semibold text-text">Get started</h1>
            <p className="text-text-muted mt-between-sm">Create your Musician Tools account</p>
          </div>
        </div>

        {submitted ? (
          /* Neutral, ambiguous confirmation — never reveals whether the email
             already exists (story 7.7 + hard gate 7.13: register no longer
             auto-logs-in, so a new and an existing email show the SAME screen).
             You must click the link to activate the account before signing in. */
          <Notice tone="info" bodyClassName="space-y-between-sm">
            <p className="font-medium">Check your email</p>
            <p>
              We&apos;ve sent a confirmation link. Click it to activate your account, then sign in. If you already have
              an account, we&apos;ve emailed you about it instead.
            </p>
            <button
              type="button"
              onClick={handleResend}
              disabled={resending}
              className="btn-link btn-link-inherit"
            >
              {resending ? 'Sending…' : 'Resend the link'}
            </button>
            {resendMessage && <span className="block text-text-muted">{resendMessage}</span>}
            <Link to="/login" className="block text-accent-text font-medium hover:text-accent-text-hover">
              Go to sign in
            </Link>
          </Notice>
        ) : (
        <>
        {/* Error Message */}
        <FormError message={error} attempt={attempt} />

        {/* Form */}
        <form onSubmit={handleSubmit} className="space-y-between-lg">
          <Field label="Username">
            {control => (
              <input
                {...control}
                className="input-base"
                type="text"
                name="name"
                placeholder="Choose a username"
                value={formData.name}
                onChange={handleChange}
                required
                disabled={loading}
              />
            )}
          </Field>

          <Field label="Email">
            {control => (
              <input
                {...control}
                className="input-base"
                type="email"
                name="email"
                placeholder="Enter your email"
                value={formData.email}
                onChange={handleChange}
                required
                disabled={loading}
              />
            )}
          </Field>

          <Field label="Password">
            {control => (
              <input
                {...control}
                className="input-base"
                type="password"
                name="password"
                placeholder="Create a password"
                value={formData.password}
                onChange={handleChange}
                required
                disabled={loading}
              />
            )}
          </Field>

          <Field label="Confirm Password">
            {control => (
              <input
                {...control}
                className="input-base"
                type="password"
                name="confirmPassword"
                placeholder="Confirm your password"
                value={formData.confirmPassword}
                onChange={handleChange}
                required
                disabled={loading}
              />
            )}
          </Field>

          <button
            type="submit"
            className="btn-primary w-full justify-center"
            disabled={loading}
          >
            {loading ? 'Creating account…' : 'Create account'}
          </button>
        </form>
        </>
        )}

        {/* Sign in link */}
        <div className="text-center text-sm text-text-muted">
          Already have an account?{' '}
          <Link to="/login" className="text-accent-text font-medium hover:text-accent-text-hover">
            Sign in
          </Link>
        </div>
      </div>
    </div>
  );
}

export default RegisterPage;
