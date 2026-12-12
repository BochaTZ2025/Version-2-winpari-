import React, { useEffect } from 'react';
import { syncArcadeSoundPrefs } from '../data/storage';

interface CrashGameFrameProps {
  assetFileName: 'aviator.html' | 'jetx.html';
  backgroundHex: string;
  soundEnabled: boolean;
  className?: string;
}

export const CrashGameFrame: React.FC<CrashGameFrameProps> = ({
  assetFileName,
  backgroundHex,
  soundEnabled,
  className = 'w-full h-[540px]',
}) => {
  useEffect(() => {
    syncArcadeSoundPrefs(soundEnabled);
  }, [soundEnabled]);

  return (
    <div
      className={`overflow-hidden rounded-xl border border-white/10 ${className}`}
      style={{ backgroundColor: backgroundHex }}
    >
      <iframe
        src={`/assets/${assetFileName}`}
        title={assetFileName === 'jetx.html' ? 'JetX Crash Game' : 'Aviator Crash Game'}
        className="h-full w-full border-0"
        allow="autoplay"
      />
    </div>
  );
};
