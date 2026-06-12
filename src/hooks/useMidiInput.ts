import { useCallback, useEffect, useRef, useState } from "react";

// Minimal Web MIDI typings — avoids requiring `dom.webmidi` lib settings.
type MidiMessageEvent = { data: Uint8Array };
type MidiInput = {
  id: string;
  name?: string | null;
  manufacturer?: string | null;
  state: string;
  onmidimessage: ((e: MidiMessageEvent) => void) | null;
};
type MidiAccess = {
  inputs: Map<string, MidiInput>;
  onstatechange: ((e: { port: MidiInput }) => void) | null;
};

export type MidiDevice = { id: string; name: string };

/**
 * Web MIDI input → real-time note tracking. The hook keeps a `Set` of
 * currently pressed MIDI notes that the Piano can mirror visually.
 *
 * Behavior:
 *   - auto-requests MIDI access on mount (no SysEx), browsers that
 *     don't support it just stay in `supported: false` state.
 *   - listens to ALL connected inputs and merges their events.
 *   - velocity-0 NoteOn is treated as NoteOff (standard MIDI quirk).
 */
export function useMidiInput(enabled: boolean = true) {
  const [supported, setSupported] = useState<boolean>(true);
  const [devices, setDevices] = useState<MidiDevice[]>([]);
  const [activeNotes, setActiveNotes] = useState<Set<number>>(() => new Set());
  const accessRef = useRef<MidiAccess | null>(null);
  const notesRef = useRef<Set<number>>(new Set());

  const refreshDevices = useCallback((access: MidiAccess) => {
    const list: MidiDevice[] = [];
    access.inputs.forEach((inp) => {
      list.push({ id: inp.id, name: inp.name || inp.manufacturer || "MIDI" });
    });
    setDevices(list);
  }, []);

  const handleMessage = useCallback((e: MidiMessageEvent) => {
    const [status, note, velocity] = e.data;
    const cmd = status & 0xf0;
    if (cmd === 0x90 && velocity > 0) {
      // NoteOn
      const next = new Set(notesRef.current);
      next.add(note);
      notesRef.current = next;
      setActiveNotes(next);
    } else if (cmd === 0x80 || (cmd === 0x90 && velocity === 0)) {
      // NoteOff
      const next = new Set(notesRef.current);
      next.delete(note);
      notesRef.current = next;
      setActiveNotes(next);
    }
  }, []);

  const bindInputs = useCallback(
    (access: MidiAccess) => {
      access.inputs.forEach((inp) => {
        inp.onmidimessage = handleMessage;
      });
      refreshDevices(access);
    },
    [handleMessage, refreshDevices],
  );

  useEffect(() => {
    if (!enabled) return;
    const nav = navigator as unknown as {
      requestMIDIAccess?: (opts?: { sysex?: boolean }) => Promise<MidiAccess>;
    };
    if (typeof nav.requestMIDIAccess !== "function") {
      setSupported(false);
      return;
    }
    let cancelled = false;
    nav
      .requestMIDIAccess({ sysex: false })
      .then((access) => {
        if (cancelled) return;
        accessRef.current = access;
        bindInputs(access);
        access.onstatechange = () => bindInputs(access);
      })
      .catch(() => setSupported(false));
    return () => {
      cancelled = true;
      const access = accessRef.current;
      if (access) {
        access.inputs.forEach((inp) => (inp.onmidimessage = null));
        access.onstatechange = null;
      }
    };
  }, [enabled, bindInputs]);

  return { supported, devices, activeNotes };
}
