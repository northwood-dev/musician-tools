import React, { useEffect, useState } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { profileService, type Profile } from '../services/profileService';
import { RateLimitError } from '../services/rateLimit';
import { FormError } from '../components/FormError';
import { Notice } from '../components/Notice';
import { useToast } from '../contexts/ToastContext';
import { Page } from '../components/Page';
import { Section } from '../components/Section';
import { Field } from '../components/Field';
import { LoadFailed } from '../components/LoadFailed';

// A server's own words are passed through (they say what to fix); a network failure's
// "Failed to fetch" is not, so it falls back to the form's sentence (#352).
// Every message ends with a period (#352), the server's too ("Current password is incorrect").
const serverMessage = (err: unknown, fallback: string) => {
  if (!(err instanceof Error) || err instanceof TypeError || !err.message) return fallback;
  return /[.!?]$/.test(err.message) ? err.message : `${err.message}.`;
};

function ProfilePage() {
  const { patchUser } = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  // #379: a success is a toast from the system (#352); errors stay in their form.
  const toast = useToast();

  // Display name
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  // Bumped on each submit, passed to FormError as `attempt`: a client-side mistake made
  // twice is announced twice (#27).
  const [nameAttempt, setNameAttempt] = useState(0);
  const [savingName, setSavingName] = useState(false);

  // Email (verify-before-switch, story 7.11)
  const [newEmail, setNewEmail] = useState('');
  const [emailMsg, setEmailMsg] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  // A rate-limit 429 (story 15.1): FormError shows it as information, not a mistake.
  const [emailRateLimited, setEmailRateLimited] = useState(false);
  const [savingEmail, setSavingEmail] = useState(false);

  // Password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwAttempt, setPwAttempt] = useState(0); // same as nameAttempt
  const [pwRateLimited, setPwRateLimited] = useState(false);
  const [savingPw, setSavingPw] = useState(false);

  const loadProfile = () => {
    setLoadFailed(false);
    profileService.getProfile()
      .then((p) => {
        setProfile(p);
        setName(p.name);
        // Story 19.2: rehydrate the curator flag so a user promoted in the DB after
        // login sees the "Curate" entry after visiting Profile (no full re-login).
        patchUser({ isCurator: !!p.isCurator });
      })
      .catch(() => setLoadFailed(true));
  };

  useEffect(() => {
    loadProfile();
    // Mount-once profile load; patchUser is a stable-intent context fn we don't want
    // in deps (it isn't memoized → would re-fetch every render).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    setNameError(null);
    setNameAttempt(n => n + 1);
    if (!name.trim()) {
      setNameError("The name can't be empty.");
      return;
    }
    try {
      setSavingName(true);
      const updated = await profileService.updateName(name.trim());
      setProfile((prev) => (prev ? { ...prev, name: updated.name, discriminator: updated.discriminator, handle: updated.handle } : prev));
      patchUser({ name: updated.name, discriminator: updated.discriminator, handle: updated.handle });
      toast.success('Display name updated.');
    } catch (err) {
      setNameError(serverMessage(err, "Couldn't update your name. Try again."));
    } finally {
      setSavingName(false);
    }
  };

  const handleRequestEmailChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError(null);
    setEmailRateLimited(false);
    setEmailMsg(null);
    try {
      setSavingEmail(true);
      await profileService.requestEmailChange(newEmail.trim());
      // Generic, anti-enumeration message — never reveals if the address is taken.
      setEmailMsg('If that address is available, we sent a confirmation link to it. Your current email stays until you confirm.');
      setNewEmail('');
    } catch (err) {
      if (err instanceof RateLimitError) {
        setEmailRateLimited(true);
        setEmailError(err.message);
      } else {
        setEmailError(serverMessage(err, "Couldn't request the change. Try again."));
      }
    } finally {
      setSavingEmail(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError(null);
    setPwAttempt(n => n + 1);
    setPwRateLimited(false);
    if (newPassword.length < 10) {
      setPwError('The new password must be at least 10 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError("The new password and its confirmation don't match.");
      return;
    }
    try {
      setSavingPw(true);
      await profileService.changePassword(currentPassword, newPassword, confirmPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success('Password changed. Your other sessions were signed out.');
    } catch (err) {
      if (err instanceof RateLimitError) {
        setPwRateLimited(true);
        setPwError(err.message);
      } else {
        setPwError(serverMessage(err, "Couldn't change your password. Try again."));
      }
    } finally {
      setSavingPw(false);
    }
  };

  return (
    <Page width="content" title="Profile">
      <div className="flex flex-col gap-section">

      {/* Display name */}
      <Section title="Display name">
        {/* #224: no name form without the profile — a name typed into an empty field would be
            saved blind. The Email section waits for it too; Password doesn't need it. */}
        <LoadFailed failed={loadFailed} onRetry={loadProfile}>Couldn't load your profile.</LoadFailed>
        {profile && (<>
          <p className="text-sm text-text-subtle">Your handle: <span className="font-mono">{profile.handle}</span></p>
          <form onSubmit={handleSaveName} className="space-y-between-md">
          <FormError message={nameError} attempt={nameAttempt} />
          <Field label="Display name" labelHidden>
            {control => (
              <input
                {...control}
                className="input-base"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Display name"
                disabled={savingName}
              />
            )}
          </Field>
          <button type="submit" className="btn-primary" disabled={savingName}>
            {savingName ? 'Saving…' : 'Save name'}
          </button>
          </form>
        </>)}
      </Section>

      {/* Email — verify-before-switch (story 7.11). Only with the profile (#224): without it the
          page can't tell a current address that must be verified first. */}
      {profile && <Section title="Email">
        <p className="text-sm text-text-muted">{profile?.email ?? '—'}</p>
        {profile?.pendingEmail && (
          <p className="text-xs text-warning">
            Pending change to <span className="font-medium">{profile.pendingEmail}</span> — check that inbox to confirm.
          </p>
        )}
        {profile && !profile.emailVerified ? (
          // Changing email requires a verified current address (server: requireVerified
          // → 403). Surface that instead of letting the form fail opaquely.
          <p className="text-xs text-warning">
            Verify your current email first (use the banner above) to be able to change it.
          </p>
        ) : (
          <form onSubmit={handleRequestEmailChange} className="space-y-between-md">
            <FormError message={emailError} rateLimited={emailRateLimited} />
            {emailMsg && <Notice tone="success" label="Email change">{emailMsg}</Notice>}
            <Field label="New email address" labelHidden>
              {control => (
                <input
                  {...control}
                  className="input-base"
                  type="email"
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  placeholder="New email address"
                  required
                  disabled={savingEmail}
                />
              )}
            </Field>
            <button type="submit" className="btn-primary" disabled={savingEmail}>
              {savingEmail ? 'Sending…' : 'Change email'}
            </button>
          </form>
        )}
      </Section>}

      {/* Password */}
      <Section title="Password">
        <form onSubmit={handleChangePassword} className="space-y-between-md">
          <FormError message={pwError} rateLimited={pwRateLimited} attempt={pwAttempt} />
          {/* Labels for assistive tech only: the placeholders already show them (#272). */}
          <Field label="Current password" labelHidden>
            {control => (
              <input
                {...control}
                className="input-base"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Current password"
                autoComplete="current-password"
                disabled={savingPw}
              />
            )}
          </Field>
          <Field label="New password" labelHidden>
            {control => (
              <input
                {...control}
                className="input-base"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="New password (at least 10 characters)"
                autoComplete="new-password"
                disabled={savingPw}
              />
            )}
          </Field>
          <Field label="Confirm new password" labelHidden>
            {control => (
              <input
                {...control}
                className="input-base"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Confirm new password"
                autoComplete="new-password"
                disabled={savingPw}
              />
            )}
          </Field>
          <button type="submit" className="btn-primary" disabled={savingPw}>
            {savingPw ? 'Changing…' : 'Change password'}
          </button>
        </form>
      </Section>
      </div>
    </Page>
  );
}

export default ProfilePage;
