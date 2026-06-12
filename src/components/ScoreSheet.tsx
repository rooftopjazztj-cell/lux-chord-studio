import { useEffect, useRef } from "react";
import { ChordStaff } from "./ChordStaff";
import type { Section } from "@/hooks/usePlaybackEngine";

export function ScoreSheet({
  sections,
  sectionIdx,
  barInSection,
  activeChordIndex,
  isPlaying,
  beatFloat,
  beatsPerBar,
  onSeek,
}: {
  sections: Section[];
  sectionIdx: number;
  barInSection: number;
  activeChordIndex: number;
  isPlaying: boolean;
  beatFloat: number;
  beatsPerBar: number;
  onSeek?: (absoluteBar: number, beatOffset: number) => void;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isPlaying) return;
    const el = containerRef.current?.querySelector<HTMLElement>("[data-active-bar]");
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [sectionIdx, barInSection, isPlaying]);

  return (
    <div
      ref={containerRef}
      className="relative mx-auto flex max-h-[44vh] w-full max-w-3xl flex-col gap-5 overflow-y-auto px-1 py-1 scrollbar-thin"
      style={{ scrollBehavior: "smooth" }}
    >
      {sections.map((s, i) => (
        <ChordStaff
          key={i}
          section={s.hideHeader ? "" : s.name}
          bars={s.hideHeader ? "" : s.bars}
          startBar={s.start}
          chords={s.chords}
          activeIndex={sectionIdx === i ? barInSection : undefined}
          activeChordIndex={sectionIdx === i ? activeChordIndex : undefined}
          isCurrentSection={sectionIdx === i}
          beatFloat={beatFloat}
          beatsPerBar={beatsPerBar}
          onSeek={onSeek}
        />
      ))}
    </div>
  );
}
