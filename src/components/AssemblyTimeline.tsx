import React from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  SkipBack,
  SkipForward,
  Wrench,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import type { LegoTableConfig } from '../cad/params';
import { getAssemblyPhases } from '../scene/assemblyTimeline';

interface AssemblyTimelineProps {
  config: LegoTableConfig;
  progress: number;
  isPlaying: boolean;
  speed: number;
  isOpen: boolean;
  onToggleOpen: () => void;
  onChangeProgress: (val: number) => void;
  onTogglePlay: () => void;
  onReset: () => void;
  onChangeSpeed: (s: number) => void;
}

export const AssemblyTimeline: React.FC<AssemblyTimelineProps> = ({
  config,
  progress,
  isPlaying,
  speed,
  isOpen,
  onToggleOpen,
  onChangeProgress,
  onTogglePlay,
  onReset,
  onChangeSpeed,
}) => {
  const phases = getAssemblyPhases(config);
  const currentStepIdx = Math.min(phases.length - 1, Math.max(0, Math.ceil(Math.max(0.01, progress)) - 1));
  const activePhase = phases[currentStepIdx];

  if (!isOpen) {
    return (
      <div className="timeline-dock collapsed">
        <div className="timeline-mini-bar">
          <button
            type="button"
            className="play-btn compact"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause Assembly' : 'Play Assembly'}
          >
            {isPlaying ? <Pause size={14} /> : <Play size={14} />}
            <span>{isPlaying ? 'Pause' : progress >= 8 ? 'Replay' : 'Play'}</span>
          </button>
          <span className="mini-step-pill">
            {activePhase.step}/8 · {activePhase.shortLabel}
          </span>
          <input
            type="range"
            min={0}
            max={8}
            step={0.02}
            value={progress}
            onChange={(e) => onChangeProgress(parseFloat(e.target.value))}
            className="timeline-scrubber mini"
            aria-label="Assembly Timeline Progress"
          />
          <button
            type="button"
            className="icon-btn"
            onClick={onToggleOpen}
            title="Expand Assembly Timeline"
            aria-label="Expand Assembly Timeline"
          >
            <ChevronUp size={16} />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="timeline-dock">
      {/* Current Step Card */}
      <div className="timeline-step-card">
        <div className="step-card-header">
          <div className="step-badge">
            <Wrench size={14} />
            <span>STEP {activePhase.step} / 8</span>
          </div>
          <h4>{activePhase.title}</h4>
          <span className="step-fasteners">{activePhase.fastenersUsed}</span>
          <button
            type="button"
            className="icon-btn compact-collapse"
            onClick={onToggleOpen}
            title="Collapse Assembly Timeline"
            aria-label="Collapse Assembly Timeline"
          >
            <ChevronDown size={15} />
          </button>
        </div>
        <p className="step-summary">{activePhase.summary}</p>
        <div className="step-meta-row">
          <div className="step-parts">
            {activePhase.partsUsed.map((p) => (
              <span key={p} className="part-pill">{p}</span>
            ))}
          </div>
          <span className="step-tip">Tip: {activePhase.proTip}</span>
        </div>
      </div>

      {/* Controls & Scrubber */}
      <div className="timeline-controls-row">
        <div className="transport-btns">
          <button
            type="button"
            className="icon-btn"
            title="Reset to Step 0"
            onClick={onReset}
            aria-label="Reset Assembly"
          >
            <RotateCcw size={15} />
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Previous Phase"
            onClick={() => onChangeProgress(Math.max(0, Math.floor(progress - 0.01)))}
            aria-label="Previous Assembly Phase"
          >
            <SkipBack size={15} />
          </button>
          <button
            type="button"
            className="play-btn"
            onClick={onTogglePlay}
            aria-label={isPlaying ? 'Pause Assembly' : 'Play Assembly'}
          >
            {isPlaying ? <Pause size={16} /> : <Play size={16} />}
            <span>{isPlaying ? 'Pause' : progress >= 8 ? 'Replay' : 'Play'}</span>
          </button>
          <button
            type="button"
            className="icon-btn"
            title="Next Phase"
            onClick={() => onChangeProgress(Math.min(8, Math.floor(progress) + 1))}
            aria-label="Next Assembly Phase"
          >
            <SkipForward size={15} />
          </button>
          <div className="speed-pills">
            {[0.5, 1, 2].map((s) => (
              <button
                key={s}
                type="button"
                className={`speed-btn ${speed === s ? 'active' : ''}`}
                onClick={() => onChangeSpeed(s)}
              >
                {s}×
              </button>
            ))}
          </div>
        </div>

        <div className="scrubber-wrap">
          <input
            type="range"
            min={0}
            max={8}
            step={0.02}
            value={progress}
            onChange={(e) => onChangeProgress(parseFloat(e.target.value))}
            className="timeline-scrubber"
            aria-label="Assembly Timeline Progress"
          />
          <div className="phase-markers">
            {phases.map((ph) => {
              const reached = progress >= ph.step - 0.05;
              const current = activePhase.step === ph.step;
              return (
                <button
                  key={ph.step}
                  type="button"
                  className={`phase-marker ${reached ? 'reached' : ''} ${current ? 'current' : ''}`}
                  onClick={() => onChangeProgress(ph.step)}
                >
                  <span className="marker-num">{ph.step}</span>
                  <span className="marker-label">{ph.shortLabel}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
