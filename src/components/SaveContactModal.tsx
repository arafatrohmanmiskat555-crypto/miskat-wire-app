import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, Phone, Smartphone, Trash2, User } from 'lucide-react';
import type { ContactEntry, PublicUserView } from '../types/chat';
import { apiRequest } from '../utils/api';
import { formatBDPhoneDisplay, normalizeBDPhone } from '../utils/phone';

interface SaveContactModalProps {
  token: string;
  initialPhone?: string;
  initialName?: string;
  peer?: PublicUserView | null;
  mode?: 'save' | 'edit';
  onClose: () => void;
  onSaved: (contact: ContactEntry) => void;
  onDeleted?: () => void;
}

function splitName(fullName: string): { first: string; last: string } {
  const clean = fullName.trim();
  if (!clean || clean.startsWith('+880') || clean.startsWith('01')) {
    return { first: '', last: '' };
  }
  const parts = clean.split(/\s+/);
  if (parts.length === 1) return { first: parts[0], last: '' };
  return { first: parts[0], last: parts.slice(1).join(' ') };
}

function downloadVCard(fullName: string, phone: string) {
  const cleanPhone = phone.replace(/[^\d+]/g, '');
  const parts = fullName.trim().split(/\s+/);
  const first = parts[0] || fullName;
  const last = parts.slice(1).join(' ');
  const vcard = [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${last};${first};;;`,
    `FN:${fullName.trim()}`,
    `TEL;TYPE=CELL:${cleanPhone}`,
    'NOTE:Saved from MISKAT WIRE',
    'END:VCARD',
  ].join('\r\n');
  const blob = new Blob([vcard], { type: 'text/vcard;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${fullName.trim().replace(/\s+/g, '_') || 'contact'}.vcf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function SaveContactModal({
  token,
  initialPhone = '',
  initialName = '',
  peer,
  mode = 'save',
  onClose,
  onSaved,
  onDeleted,
}: SaveContactModalProps) {
  const startingPhone = peer?.phone || initialPhone;
  const startingName = peer?.savedName || initialName || (peer?.isContact ? peer.name : '');
  const split = splitName(startingName);

  const [firstName, setFirstName] = useState(split.first);
  const [lastName, setLastName] = useState(split.last);
  const [phoneInput, setPhoneInput] = useState(
    startingPhone ? formatBDPhoneDisplay(startingPhone) : '',
  );
  const [syncToDevice, setSyncToDevice] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const nextPhone = peer?.phone || initialPhone;
    const nextName = peer?.savedName || initialName || (peer?.isContact ? peer.name : '');
    const s = splitName(nextName);
    setFirstName(s.first);
    setLastName(s.last);
    setPhoneInput(nextPhone ? formatBDPhoneDisplay(nextPhone) : '');
    setError(null);
  }, [peer?.id, peer?.phone, peer?.savedName, peer?.isContact, peer?.name, initialPhone, initialName]);

  const phoneLocked = Boolean(peer?.phone);
  const title = mode === 'edit' || peer?.isContact ? 'Edit contact' : 'Save contact';

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const fullName = `${firstName.trim()} ${lastName.trim()}`.trim().slice(0, 60);
    if (!fullName) {
      setError('দয়া করে First name বা Last name লিখুন।');
      return;
    }

    const rawPhone = phoneLocked ? peer!.phone : phoneInput.trim();
    const normalized = normalizeBDPhone(rawPhone);
    if (!normalized) {
      setError('সঠিক বাংলাদেশের মোবাইল নম্বর (+880 1XXX-XXXXXX) দিন।');
      return;
    }

    setSaving(true);
    try {
      const res = await apiRequest<{ contact: ContactEntry }>('/api/contacts', {
        method: 'POST',
        token,
        body: {
          phone: normalized,
          savedName: fullName,
        },
      });
      if (syncToDevice) {
        downloadVCard(fullName, normalized);
      }
      onSaved(res.contact);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Contact save করা যায়নি।');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[70] bg-[#0B141A] text-[#E9EDEF] flex flex-col">
      {/* Top Bar matching reference video */}
      <header className="h-14 px-3 bg-[#111B21] border-b border-white/[0.06] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onClose}
            aria-label="Back"
            className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-5.5 h-5.5" />
          </button>
          <h1 className="text-lg font-semibold truncate">{title}</h1>
        </div>
        {onDeleted && peer?.isContact && (
          <button
            type="button"
            onClick={onDeleted}
            title="Remove from contacts"
            className="w-10 h-10 rounded-full hover:bg-rose-500/15 text-rose-400 flex items-center justify-center cursor-pointer"
          >
            <Trash2 className="w-5 h-5" />
          </button>
        )}
      </header>

      <form onSubmit={handleSave} className="flex-1 flex flex-col min-h-0">
        <div className="flex-1 overflow-y-auto px-5 py-6 space-y-5 max-w-lg w-full mx-auto">
          {error && (
            <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-400/50 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* First name */}
          <div className="flex items-start gap-4">
            <div className="w-9 h-12 flex items-center justify-center text-slate-400 shrink-0">
              <User className="w-5 h-5" />
            </div>
            <div className="flex-1 space-y-3">
              <div>
                <label className="block text-xs font-medium text-[#00A884] mb-1">
                  First name
                </label>
                <input
                  type="text"
                  maxLength={35}
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                  placeholder="First name"
                  autoFocus
                  className="w-full px-3.5 py-3 rounded-xl border-2 border-[#00A884]/70 focus:border-[#00A884] bg-[#0F1720] text-[0.95rem] text-white placeholder:text-slate-500 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1">
                  Last name
                </label>
                <input
                  type="text"
                  maxLength={35}
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                  placeholder="Last name (optional)"
                  className="w-full px-3.5 py-3 rounded-xl border border-white/15 focus:border-[#00A884] bg-[#0F1720] text-[0.95rem] text-white placeholder:text-slate-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Phone */}
          <div className="flex items-start gap-4">
            <div className="w-9 h-12 flex items-center justify-center text-slate-400 shrink-0">
              <Phone className="w-5 h-5" />
            </div>
            <div className="flex-1">
              <label className="block text-xs font-medium text-slate-400 mb-1">
                Phone
              </label>
              <div className="flex items-center gap-2.5 px-3.5 py-3 rounded-xl border border-white/15 bg-[#0F1720]">
                <span className="text-base shrink-0" aria-hidden="true">
                  🇧🇩
                </span>
                <input
                  type="tel"
                  value={phoneInput}
                  readOnly={phoneLocked}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="+880 1XXX-XXXXXX"
                  className={`flex-1 min-w-0 bg-transparent text-[0.95rem] font-mono-tabular text-white placeholder:text-slate-500 focus:outline-none ${
                    phoneLocked ? 'opacity-90 cursor-default' : ''
                  }`}
                />
              </div>
              <p className="text-[0.72rem] text-slate-400 mt-1.5">
                Save করলে নাম ও নম্বর MISKAT WIRE-এর Contact List-এ যুক্ত হবে। Save না করলে Contact List-এ দেখাবে না।
              </p>
            </div>
          </div>

          {/* Sync number to device toggle (matching video) */}
          <button
            type="button"
            onClick={() => setSyncToDevice((v) => !v)}
            className="w-full flex items-center justify-between gap-4 py-3 px-2 rounded-xl hover:bg-white/5 cursor-pointer"
          >
            <div className="flex items-center gap-4 min-w-0 text-left">
              <div className="w-9 h-9 flex items-center justify-center text-slate-400 shrink-0">
                <Smartphone className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <div className="text-[0.95rem] font-medium text-white">
                  Sync number to device
                </div>
                <div className="text-xs text-slate-400">
                  Save করা সময় ফোনে vCard (.vcf) ডাউনলোড করবে
                </div>
              </div>
            </div>
            <span
              className={`w-12 h-7 rounded-full p-1 transition-colors shrink-0 flex items-center ${
                syncToDevice ? 'bg-[#00A884] justify-end' : 'bg-slate-600/80 justify-start'
              }`}
            >
              <span className="w-5 h-5 rounded-full bg-white shadow" />
            </span>
          </button>
        </div>

        {/* Full-width Save Button */}
        <div className="p-4 bg-[#111B21] border-t border-white/[0.06] shrink-0">
          <button
            type="submit"
            disabled={saving}
            className="w-full max-w-lg mx-auto min-h-[48px] rounded-full bg-[#00A884] hover:bg-[#02ba92] active:scale-[0.99] disabled:opacity-50 text-[#041b15] font-bold text-[0.95rem] flex items-center justify-center gap-2 transition cursor-pointer shadow-lg"
          >
            <Check className="w-5 h-5 stroke-[2.5]" />
            <span>{saving ? 'Saving...' : 'Save'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
