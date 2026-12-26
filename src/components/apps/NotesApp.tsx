import { useState } from 'react';
import { Keyboard, Plus, Trash2 } from 'lucide-react';
import type { NoteItem } from '../../types/spatial';

const ARABIC_KEYS = [
  ['ض', 'ص', 'ث', 'ق', 'ف', 'غ', 'ع', 'ه', 'خ', 'ح', 'ج'],
  ['ش', 'س', 'ي', 'ب', 'ل', 'ا', 'ت', 'ن', 'م', 'ك', 'ط'],
  ['ئ', 'ء', 'ؤ', 'ر', 'لا', 'ى', 'ة', 'و', 'ز', 'ظ', 'ذ'],
];

interface NotesAppProps {
  notes: NoteItem[];
  onChangeNotes: (next: NoteItem[]) => void;
}

export function NotesApp({ notes, onChangeNotes }: NotesAppProps) {
  const [selectedId, setSelectedId] = useState<string>(notes[0]?.id ?? '');
  const [showKeyboard, setShowKeyboard] = useState(false);

  const active = notes.find((n) => n.id === selectedId) ?? notes[0];

  const handleCreate = () => {
    const item: NoteItem = {
      id: `note-${Date.now()}`,
      title: 'ملاحظة جديدة',
      content: '',
      updatedAt: Date.now(),
    };
    onChangeNotes([item, ...notes]);
    setSelectedId(item.id);
  };

  const handleDelete = (id: string) => {
    const next = notes.filter((n) => n.id !== id);
    if (next.length === 0) {
      const fresh: NoteItem = {
        id: `note-${Date.now()}`,
        title: 'ملاحظة جديدة',
        content: '',
        updatedAt: Date.now(),
      };
      onChangeNotes([fresh]);
      setSelectedId(fresh.id);
      return;
    }
    onChangeNotes(next);
    if (active?.id === id) setSelectedId(next[0].id);
  };

  const updateActive = (patch: Partial<NoteItem>) => {
    if (!active) return;
    onChangeNotes(
      notes.map((n) => (n.id === active.id ? { ...n, ...patch, updatedAt: Date.now() } : n)),
    );
  };

  const tapKey = (k: string) => {
    if (!active) return;
    if (k === 'BACKSPACE') {
      updateActive({ content: active.content.slice(0, -1) });
    } else if (k === 'SPACE') {
      updateActive({ content: `${active.content} ` });
    } else if (k === 'ENTER') {
      updateActive({ content: `${active.content}\n` });
    } else {
      updateActive({ content: `${active.content}${k}` });
    }
  };

  return (
    <div className="flex h-full flex-col gap-2 text-white">
      <div className="flex items-center justify-between gap-2 border-b border-white/15 pb-2">
        <div className="flex items-center gap-1.5 overflow-x-auto spatial-scroll">
          {notes.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => setSelectedId(n.id)}
              className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1 text-xs font-medium transition-colors ${
                active?.id === n.id
                  ? 'bg-amber-400/90 text-slate-950'
                  : 'bg-white/10 text-white/85 hover:bg-white/20'
              }`}
            >
              {n.title || 'بدون عنوان'}
            </button>
          ))}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setShowKeyboard((v) => !v)}
            aria-label={showKeyboard ? 'إخفاء لوحة المفاتيح العربية' : 'إظهار لوحة المفاتيح العربية'}
            aria-pressed={showKeyboard}
            className={`flex h-8 w-8 items-center justify-center rounded-lg transition-colors ${
              showKeyboard ? 'bg-white text-slate-900' : 'bg-white/10 text-white hover:bg-white/20'
            }`}
          >
            <Keyboard className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={handleCreate}
            aria-label="ملاحظة جديدة"
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-white transition-colors hover:bg-white/20"
          >
            <Plus className="h-4 w-4" />
          </button>
          {active && (
            <button
              type="button"
              onClick={() => handleDelete(active.id)}
              aria-label={`حذف ملاحظة ${active.title}`}
              className="flex h-8 w-8 items-center justify-center rounded-lg bg-white/10 text-rose-200 transition-colors hover:bg-rose-500/40"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {active && (
        <div className="flex min-h-0 flex-1 flex-col gap-1.5">
          <input
            type="text"
            aria-label="عنوان الملاحظة"
            value={active.title}
            onChange={(e) => updateActive({ title: e.target.value })}
            placeholder="عنوان الملاحظة..."
            className="w-full rounded-xl bg-black/25 px-3 py-1.5 text-sm font-semibold text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-amber-300/70"
          />
          <textarea
            aria-label="نص الملاحظة"
            value={active.content}
            onChange={(e) => updateActive({ content: e.target.value })}
            placeholder="اكتب ملاحظتك أو افتح لوحة المفاتيح العائمة..."
            className="min-h-0 flex-1 resize-none rounded-xl bg-black/25 p-3 text-sm leading-relaxed text-white placeholder:text-white/50 focus:outline-none focus:ring-2 focus:ring-amber-300/70 spatial-scroll"
          />
        </div>
      )}

      {showKeyboard && (
        <div
          className="flex flex-col gap-1 rounded-2xl border border-white/15 bg-black/45 p-2"
          aria-label="لوحة المفاتيح العربية المكانية"
        >
          {ARABIC_KEYS.map((row, rIdx) => (
            <div key={rIdx} className="grid grid-cols-11 gap-1">
              {row.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => tapKey(k)}
                  className="h-7 rounded-md bg-white/15 text-xs font-medium text-white transition-colors hover:bg-white/30 active:scale-95"
                >
                  {k}
                </button>
              ))}
            </div>
          ))}
          <div className="grid grid-cols-6 gap-1">
            <button
              type="button"
              onClick={() => tapKey('ENTER')}
              className="h-7 rounded-md bg-white/15 text-xs text-white hover:bg-white/30"
            >
              سطر
            </button>
            <button
              type="button"
              onClick={() => tapKey('SPACE')}
              className="col-span-4 h-7 rounded-md bg-white/20 text-xs font-medium text-white hover:bg-white/35"
            >
              مسافة
            </button>
            <button
              type="button"
              onClick={() => tapKey('BACKSPACE')}
              className="h-7 rounded-md bg-rose-500/40 text-xs text-white hover:bg-rose-500/60"
            >
              مسح
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
