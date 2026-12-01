import { useState, useEffect, useCallback } from 'react';
import { apiFetch } from '../utils/api';
import {
  Inbox,
  User,
  Clock,
  RefreshCw,
  MessageSquare,
  Plus,
  Check,
  Trash2
} from 'lucide-react';
import { useAuth } from './AuthContext.js';

function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()}, ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function InquiriesManager() {
  const { token } = useAuth();
  const [inquiries, setInquiries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [noteDrafts, setNoteDrafts] = useState({});
  const [savingNoteId, setSavingNoteId] = useState(null);
  const [deletingNoteId, setDeletingNoteId] = useState(null);
  const [deletingId, setDeletingId] = useState(null);

  const fetchInquiries = useCallback(async () => {
    try {
      const res = await apiFetch('/api/admin/inquiries', {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      setInquiries(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    // Network completion updates state asynchronously; this effect owns initial loading.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void fetchInquiries();
  }, [fetchInquiries]);

  const deleteInquiry = async (inq) => {
    if (!window.confirm(`Delete the inquiry from ${inq.name || 'this guest'}? This cannot be undone.`)) return;
    setDeletingId(inq.id);
    try {
      const res = await apiFetch(`/api/admin/inquiries/${inq.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete inquiry');
      setInquiries((current) => current.filter((item) => item.id !== inq.id));
    } catch (err) {
      console.error(err);
      alert(err.message || 'Could not delete the inquiry.');
    } finally {
      setDeletingId(null);
    }
  };

  const saveNote = async (inq) => {
    const text = (noteDrafts[inq.id] ?? '').trim();
    if (!text) return;
    setSavingNoteId(inq.id);
    try {
      const res = await apiFetch(`/api/admin/inquiries/${inq.id}/notes`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ text })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save note');
      setInquiries((current) => current.map((item) => (
        item.id === inq.id ? { ...item, notes: data.inquiry.notes } : item
      )));
      setNoteDrafts((prev) => ({ ...prev, [inq.id]: '' }));
    } catch (err) {
      console.error(err);
      alert(err.message || 'Could not save the note.');
    } finally {
      setSavingNoteId(null);
    }
  };

  const deleteNote = async (inq, noteId) => {
    if (!window.confirm('Delete this note? This cannot be undone.')) return;
    setDeletingNoteId(noteId);
    try {
      const res = await apiFetch(`/api/admin/inquiries/${inq.id}/notes/${noteId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to delete note');
      setInquiries((current) => current.map((item) => (
        item.id === inq.id ? { ...item, notes: data.inquiry.notes } : item
      )));
    } catch (err) {
      console.error(err);
      alert(err.message || 'Could not delete the note.');
    } finally {
      setDeletingNoteId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#10281e] p-5 rounded-2xl border border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <Inbox className="w-5 h-5 text-[#caa34b]" />
            Guest Inquiries & Booking Leads
          </h2>
          <p className="text-xs text-white/60 mt-1">
            Real-time messages, booking dates, guest counts, and inquiries submitted from the public contact forms.
          </p>
        </div>

        <button
          onClick={() => { setLoading(true); void fetchInquiries(); }}
          className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold rounded-xl flex items-center gap-2 transition"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh Leads
        </button>
      </div>

      {loading ? (
        <div className="py-12 text-center text-white/40 text-xs">Loading inquiries...</div>
      ) : inquiries.length === 0 ? (
        <div className="py-16 text-center border border-dashed border-white/10 rounded-2xl p-8 bg-[#10281e]">
          <Inbox className="w-12 h-12 text-white/20 mx-auto mb-3" />
          <p className="text-sm text-white/60 font-medium">No booking inquiries received yet.</p>
          <p className="text-xs text-white/40 mt-1">
            When visitors fill out the booking form on the homepage or contact page, their leads will appear here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {inquiries.map((inq) => (
            <div key={inq.id} className="bg-[#10281e] border border-white/10 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm text-white flex items-center gap-2">
                  <User className="w-4 h-4 text-[#caa34b]" />
                  {inq.name || 'Anonymous Guest'}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-white/40 flex items-center gap-1">
                    <Clock className="w-3 h-3" />
                    {formatDateTime(inq.created_at)}
                  </span>
                  <button
                    type="button"
                    onClick={() => deleteInquiry(inq)}
                    disabled={deletingId === inq.id}
                    title="Delete inquiry"
                    className="p-1 rounded-lg text-red-400 hover:bg-red-500/15 transition disabled:opacity-50"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs bg-[#0a1711] p-3 rounded-xl border border-white/5">
                <div>
                  <span className="text-white/40 block text-[10px]">Phone Number:</span>
                  <a href={`tel:${inq.phone}`} className="text-[#caa34b] font-medium hover:underline">
                    {inq.phone || 'N/A'}
                  </a>
                </div>
                <div>
                  <span className="text-white/40 block text-[10px]">Dates:</span>
                  <span className="text-white">{inq.dates || 'Not specified'}</span>
                </div>
                <div>
                  <span className="text-white/40 block text-[10px]">Homestay Choice:</span>
                  <span className="text-white font-medium">{inq.homestay || 'Any Stay'}</span>
                </div>
                <div>
                  <span className="text-white/40 block text-[10px]">Guest breakdown:</span>
                  <span className="text-white">{inq.adults || inq.guests} Adult(s){(inq.child_ages || []).length > 0 && ` · ${(inq.child_ages || []).length} Child(ren), ages ${(inq.child_ages || []).join(', ')}`}</span>
                </div>
              </div>

              {inq.message && (
                <div className="text-xs text-white/80 bg-white/[0.02] p-3 rounded-xl border border-white/5">
                  <span className="text-white/40 block text-[10px] mb-1">Message / Special Requests:</span>
                  <p>{inq.message}</p>
                </div>
              )}

              <div className="pt-3 border-t border-white/10 space-y-2">
                <span className="text-white/60 text-[11px] font-semibold flex items-center gap-1.5">
                  <MessageSquare className="w-3.5 h-3.5 text-[#caa34b]" />
                  Private Notes (only visible to admin)
                </span>
                {(inq.notes || []).length > 0 && (
                  <ul className="space-y-2">
                    {(inq.notes || []).map((note) => (
                      <li key={note.id} className="text-xs text-white/80 bg-[#caa34b]/10 border border-[#caa34b]/25 rounded-lg p-2.5">
                        <div className="flex items-start justify-between gap-2">
                          <p className="whitespace-pre-wrap flex-1">{note.text}</p>
                          <button
                            type="button"
                            onClick={() => deleteNote(inq, note.id)}
                            disabled={deletingNoteId === note.id}
                            title="Delete note"
                            className="p-1 rounded-md text-red-400 hover:bg-red-500/15 transition disabled:opacity-50 shrink-0"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <span className="text-[10px] text-white/40 mt-1 block">
                          {formatDateTime(note.created_at)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <textarea
                  rows={2}
                  value={noteDrafts[inq.id] ?? ''}
                  onChange={(e) => setNoteDrafts((prev) => ({ ...prev, [inq.id]: e.target.value }))}
                  placeholder="Add a private note about this inquiry..."
                  className="w-full bg-[#0a1711] border border-white/10 rounded-lg px-3 py-2 text-xs text-white placeholder-white/30 focus:outline-none focus:border-[#caa34b]"
                />
                <button
                  type="button"
                  onClick={() => saveNote(inq)}
                  disabled={savingNoteId === inq.id || !(noteDrafts[inq.id] ?? '').trim()}
                  className="px-3 py-1.5 bg-[#caa34b] text-[#10281e] font-semibold text-[11px] rounded-lg flex items-center gap-1.5 transition hover:bg-[#d8b85e] disabled:opacity-50"
                >
                  {savingNoteId === inq.id ? <Check className="w-3.5 h-3.5" /> : <Plus className="w-3.5 h-3.5" />}
                  {savingNoteId === inq.id ? 'Saving...' : 'Add Note'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

