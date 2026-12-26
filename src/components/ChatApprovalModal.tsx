import React, { useEffect, useState } from 'react';
import { ShieldAlert, CheckCircle2, XCircle, X, Loader2 } from 'lucide-react';
import { authFetch, getWorkspaceAccessToken } from '../lib/firebase.ts';
import type { ApprovalDTO } from '../shared/types.ts';

interface ChatApprovalModalProps {
  approval: ApprovalDTO | null;
  onClose: () => void;
  onResolved: (result: { approval: ApprovalDTO; message: string }) => void;
}

function defaultStartEnd(): { start: string; end: string } {
  const s = new Date(Date.now() + 60 * 60 * 1000);
  s.setMinutes(0, 0, 0);
  const e = new Date(s.getTime() + 60 * 60 * 1000);
  return {
    start: s.toISOString().slice(0, 16),
    end: e.toISOString().slice(0, 16),
  };
}

export const ChatApprovalModal: React.FC<ChatApprovalModalProps> = ({
  approval,
  onClose,
  onResolved,
}) => {
  const [note, setNote] = useState('');
  const [toEmail, setToEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [eventTitle, setEventTitle] = useState('');
  const [startLocal, setStartLocal] = useState('');
  const [endLocal, setEndLocal] = useState('');
  const [submitting, setSubmitting] = useState<'approve' | 'reject' | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!approval) return;
    const payload = (approval.payload ?? {}) as Record<string, unknown>;
    const defaults = defaultStartEnd();
    setNote('');
    setError(null);
    setToEmail(String(payload.target ?? ''));
    setSubject(String(payload.subject ?? approval.title ?? ''));
    setBody(String(payload.body ?? approval.description ?? ''));
    setEventTitle(String(payload.subject || approval.title || 'New Event'));
    setStartLocal(
      typeof payload.startIso === 'string' && payload.startIso
        ? payload.startIso.slice(0, 16)
        : defaults.start
    );
    setEndLocal(
      typeof payload.endIso === 'string' && payload.endIso
        ? payload.endIso.slice(0, 16)
        : defaults.end
    );
  }, [approval]);

  if (!approval) return null;

  const hasWorkspaceToken = Boolean(getWorkspaceAccessToken());
  const isEmail = approval.actionType === 'send_email';
  const isCalendar = approval.actionType === 'create_calendar_event';
  const canExecuteLive = hasWorkspaceToken && (isEmail || isCalendar);

  const handleDecision = async (decision: 'approved' | 'rejected') => {
    setSubmitting(decision === 'approved' ? 'approve' : 'reject');
    setError(null);
    try {
      const decideRes = await authFetch(`/api/approvals/${approval.id}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision, note: note.trim() || undefined }),
      });
      const decideJson = await decideRes.json();
      if (!decideRes.ok) {
        throw new Error(decideJson.error || 'Failed to record approval decision.');
      }

      if (decision === 'rejected') {
        onResolved({
          approval: decideJson.approval,
          message: `Action rejected: ${approval.title}`,
        });
        return;
      }

      // If approved and live Workspace access is connected, execute the real Gmail/Calendar call
      if (canExecuteLive && isEmail) {
        if (!toEmail.trim() || !toEmail.includes('@')) {
          throw new Error('Please enter a valid recipient email address before sending.');
        }
        const sendRes = await authFetch('/api/integrations/gmail/send', {
          method: 'POST',
          body: JSON.stringify({
            to: toEmail.trim(),
            subject: subject.trim() || approval.title,
            body: body.trim() || approval.description,
            approvalId: approval.id,
          }),
        });
        const sendJson = await sendRes.json();
        if (!sendRes.ok) {
          throw new Error(sendJson.error || 'Approval saved, but sending via Gmail failed.');
        }
        onResolved({
          approval: { ...decideJson.approval, status: 'executed' },
          message: `Approved and sent email to ${toEmail.trim()} via Gmail.`,
        });
        return;
      }

      if (canExecuteLive && isCalendar) {
        const startIso = new Date(startLocal).toISOString();
        const endIso = new Date(endLocal).toISOString();
        const calRes = await authFetch('/api/integrations/calendar/events', {
          method: 'POST',
          body: JSON.stringify({
            summary: eventTitle.trim() || approval.title,
            description: body.trim() || approval.description,
            startIso,
            endIso,
            approvalId: approval.id,
          }),
        });
        const calJson = await calRes.json();
        if (!calRes.ok) {
          throw new Error(calJson.error || 'Approval saved, but creating Calendar event failed.');
        }
        onResolved({
          approval: { ...decideJson.approval, status: 'executed' },
          message: `Approved and created "${eventTitle.trim()}" on Google Calendar.`,
        });
        return;
      }

      onResolved({
        approval: decideJson.approval,
        message:
          isEmail || isCalendar
            ? `Action approved and recorded. Connect Gmail & Google Calendar in Integrations to execute it live.`
            : `Action approved: ${approval.title}`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process decision.');
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="chat-approval-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-[#34493C] bg-[#141B17] p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4 border-b border-[#25312B] pb-4">
          <div className="flex items-start gap-3">
            <ShieldAlert className="w-5 h-5 text-amber-300 mt-0.5 shrink-0" />
            <div>
              <div className="text-xs text-amber-300 capitalize">
                {approval.actionType.replace(/_/g, ' ')} · {approval.riskLevel} risk
              </div>
              <h2
                id="chat-approval-title"
                className="mt-1 font-display text-lg font-semibold text-slate-100"
              >
                {approval.title}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-100"
            aria-label="Close approval dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4">
          <p className="text-sm text-slate-300 leading-relaxed">{approval.description}</p>

          {isEmail && (
            <div className="space-y-3 rounded-lg border border-[#25312B] bg-[#111714] p-3.5">
              <div>
                <label className="block text-xs text-slate-400 mb-1">To</label>
                <input
                  type="email"
                  value={toEmail}
                  onChange={(e) => setToEmail(e.target.value)}
                  placeholder="recipient@example.com"
                  className="w-full rounded-md border border-[#2C3A32] bg-[#0C110F] px-3 py-1.5 text-sm text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Subject</label>
                <input
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  className="w-full rounded-md border border-[#2C3A32] bg-[#0C110F] px-3 py-1.5 text-sm text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Message</label>
                <textarea
                  rows={4}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  className="w-full rounded-md border border-[#2C3A32] bg-[#0C110F] px-3 py-1.5 text-sm text-slate-100"
                />
              </div>
            </div>
          )}

          {isCalendar && (
            <div className="space-y-3 rounded-lg border border-[#25312B] bg-[#111714] p-3.5">
              <div>
                <label className="block text-xs text-slate-400 mb-1">Event Title</label>
                <input
                  value={eventTitle}
                  onChange={(e) => setEventTitle(e.target.value)}
                  className="w-full rounded-md border border-[#2C3A32] bg-[#0C110F] px-3 py-1.5 text-sm text-slate-100"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">Start</label>
                  <input
                    type="datetime-local"
                    value={startLocal}
                    onChange={(e) => setStartLocal(e.target.value)}
                    className="w-full rounded-md border border-[#2C3A32] bg-[#0C110F] px-2.5 py-1.5 text-xs font-mono text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-400 mb-1">End</label>
                  <input
                    type="datetime-local"
                    value={endLocal}
                    onChange={(e) => setEndLocal(e.target.value)}
                    className="w-full rounded-md border border-[#2C3A32] bg-[#0C110F] px-2.5 py-1.5 text-xs font-mono text-slate-100"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Details</label>
                <textarea
                  rows={2}
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  className="w-full rounded-md border border-[#2C3A32] bg-[#0C110F] px-3 py-1.5 text-sm text-slate-100"
                />
              </div>
            </div>
          )}

          {(isEmail || isCalendar) && !hasWorkspaceToken && (
            <p className="rounded-md border border-[#2C3A32] bg-slate-800/40 px-3 py-2 text-xs text-slate-300">
              Gmail & Google Calendar are not connected in this browser session yet. Approving now records your authorization; connect in Integrations to execute live.
            </p>
          )}

          <div>
            <label className="block text-xs text-slate-400 mb-1">Optional note</label>
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Add reason or context for audit log..."
              className="w-full rounded-md border border-[#2C3A32] bg-[#0F1512] px-3 py-1.5 text-xs text-slate-100"
            />
          </div>

          {error && (
            <p className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
              {error}
            </p>
          )}
        </div>

        <div className="mt-6 flex items-center justify-end gap-3 border-t border-[#25312B] pt-4">
          <button
            type="button"
            disabled={submitting !== null}
            onClick={() => void handleDecision('rejected')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C3A32] bg-slate-800/70 px-4 py-2 text-xs font-medium text-slate-200 hover:bg-slate-700 disabled:opacity-50"
          >
            {submitting === 'reject' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <XCircle className="w-3.5 h-3.5" />
            )}
            Reject
          </button>
          <button
            type="button"
            disabled={submitting !== null}
            onClick={() => void handleDecision('approved')}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-[#0C1A12] hover:bg-emerald-400 disabled:opacity-50"
          >
            {submitting === 'approve' ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="w-3.5 h-3.5" />
            )}
            {canExecuteLive
              ? isEmail
                ? 'Approve & Send Email'
                : 'Approve & Create Event'
              : 'Approve'}
          </button>
        </div>
      </div>
    </div>
  );
};
