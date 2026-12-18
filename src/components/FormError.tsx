import { Notice } from './Notice';

// A form's error after a failed submit, shown where the press was (#129, #352): above an
// account form's fields, above the button of the New session and playlist forms, under the
// Add bar of Instruments and Topics. Since
// #153 it is a <Notice>. One flag decides BOTH its colour and how it is announced, so
// they can't disagree:
//   • an error is red and an alert (announced at once);
//   • a rate limit ("too many attempts, try again later", story 15.1) is amber and a
//     status (announced politely) — it's information, not a mistake.
//
// `attempt` keys the message: pass a counter bumped on each submit, so a repeated
// identical error re-mounts and is announced again (#27). Only needed when the error
// can be set synchronously (client-side validation): React batches the clear and the
// set, so without the key the same text never leaves the DOM. An error that arrives
// after a server call is already re-mounted, because the message is cleared during the
// request.
export function FormError({ message, rateLimited = false, attempt }: {
  message: string | null;
  rateLimited?: boolean;
  attempt?: number;
}) {
  if (!message) return null;
  return (
    // Keyed on the attempt AND the tone: a notice whose role changes in place is not
    // reliably re-announced (Notice's rule).
    <Notice key={`${attempt ?? ''}:${rateLimited}`} tone={rateLimited ? 'warning' : 'error'}>
      {message}
    </Notice>
  );
}
