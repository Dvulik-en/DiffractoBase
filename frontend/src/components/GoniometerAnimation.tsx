import React from 'react';

interface GoniometerAnimationProps {
  compact?: boolean;
  caption?: string;
}

/**
 * Animated θ-θ X-ray diffractometer goniometer visualization.
 * Shows the X-ray source arm and detector arm sweeping synchronously around the sample stage.
 */
export const GoniometerAnimation: React.FC<GoniometerAnimationProps> = ({
  compact = false,
  caption,
}) => {
  return (
    <div className="flex flex-col items-center justify-center select-none">
      <svg
        viewBox="0 0 240 165"
        className={compact ? 'w-44 h-30' : 'w-60 h-40'}
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
      >
        {/* Outer Bragg-Brentano goniometer ring */}
        <circle
          cx="120"
          cy="108"
          r="74"
          stroke="#93B1A2"
          strokeOpacity="0.28"
          strokeWidth="1.5"
          strokeDasharray="4 4"
        />
        <circle
          cx="120"
          cy="108"
          r="62"
          stroke="#A3BBB5"
          strokeOpacity="0.45"
          strokeWidth="1"
        />

        {/* Degree tick marks */}
        <line x1="46" y1="108" x2="54" y2="108" stroke="#7B9E8B" strokeWidth="1.5" strokeOpacity="0.55" />
        <line x1="186" y1="108" x2="194" y2="108" stroke="#7B9E8B" strokeWidth="1.5" strokeOpacity="0.55" />
        <line x1="120" y1="34" x2="120" y2="42" stroke="#7B9E8B" strokeWidth="1.5" strokeOpacity="0.55" />

        {/* Base chassis */}
        <rect x="34" y="114" width="172" height="14" rx="4" fill="#E8EAEC" stroke="#DFDEE1" />
        <rect x="52" y="128" width="136" height="6" rx="2" fill="#D5DBD8" />

        {/* Left Arm (X-ray tube source) */}
        <g className="animate-arm-left">
          {/* Beam from tube to sample */}
          <line
            x1="120"
            y1="44"
            x2="120"
            y2="106"
            stroke="#7B9E8B"
            strokeWidth="1.8"
            className="animate-beam"
          />
          {/* Mechanical arm */}
          <rect x="115" y="42" width="10" height="66" rx="4" fill="#FAFCFE" stroke="#93B1A2" strokeWidth="1.5" />
          {/* Tube housing */}
          <rect x="108" y="28" width="24" height="18" rx="4" fill="#5A5A5A" />
          <circle cx="120" cy="37" r="3.5" fill="#93B1A2" />
        </g>

        {/* Right Arm (Detector) */}
        <g className="animate-arm-right">
          {/* Diffracted beam from sample to detector */}
          <line
            x1="120"
            y1="106"
            x2="120"
            y2="44"
            stroke="#7B9E8B"
            strokeWidth="1.8"
            className="animate-beam"
          />
          {/* Mechanical arm */}
          <rect x="115" y="42" width="10" height="66" rx="4" fill="#FAFCFE" stroke="#93B1A2" strokeWidth="1.5" />
          {/* Detector head */}
          <rect x="106" y="26" width="28" height="20" rx="5" fill="#7B9E8B" />
          <rect x="112" y="31" width="16" height="10" rx="2" fill="#EAEFEE" />
        </g>

        {/* Central Sample Holder Stage */}
        <circle cx="120" cy="108" r="10" fill="#FAFCFE" stroke="#7B9E8B" strokeWidth="2" />
        <rect x="108" y="103" width="24" height="4" rx="1" fill="#5A5A5A" />
        <circle cx="120" cy="105" r="2.2" fill="#93B1A2" />

        {/* Live diffraction spectrum curve at bottom */}
        <path
          d="M28 154 H58 L64 148 L68 154 H86 L92 138 L97 154 H114 L120 143 L126 154 H146 L151 132 L157 154 H176 L181 146 L186 154 H212"
          stroke="#7B9E8B"
          strokeWidth="1.8"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="animate-peak-scan"
        />
      </svg>
      {caption && (
        <span className="text-[11px] font-medium text-[#7B9E8B] tracking-wide mt-0.5">
          {caption}
        </span>
      )}
    </div>
  );
};
