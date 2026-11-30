'use client';

import * as React from 'react';
import { Mic, MicOff, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useSpeechToText } from '@/hooks/useSpeechToText';

interface SpeechToTextButtonProps {
  onTranscript: (transcript: string) => void;
  disabled?: boolean;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  appendMode?: boolean; // If true, appends to existing text; if false, replaces
}

export function SpeechToTextButton({
  onTranscript,
  disabled = false,
  className,
  size = 'md',
  appendMode = true,
}: SpeechToTextButtonProps) {
  const {
    isListening,
    transcript,
    error,
    toggleListening,
    isSupported,
  } = useSpeechToText({
    onResult: (result) => {
      onTranscript(result);
    },
    continuous: false,
    interimResults: true,
  });

  const sizeClasses = {
    sm: 'h-6 w-6 p-1',
    md: 'h-8 w-8 p-1.5',
    lg: 'h-10 w-10 p-2',
  };

  const iconSizes = {
    sm: 'h-3 w-3',
    md: 'h-4 w-4',
    lg: 'h-5 w-5',
  };

  if (!isSupported) {
    return null; // Don't show button if speech recognition is not supported
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={toggleListening}
        disabled={disabled}
        title={isListening ? 'Stop listening' : 'Start voice input'}
        className={cn(
          'flex items-center justify-center rounded-md transition-all duration-200',
          'focus:outline-none focus:ring-2 focus:ring-primary-500/50',
          isListening
            ? 'bg-red-500 hover:bg-red-600 text-white animate-pulse shadow-lg shadow-red-500/30'
            : 'bg-zinc-100 hover:bg-zinc-200 text-zinc-600 dark:bg-zinc-800 dark:hover:bg-zinc-700 dark:text-zinc-300',
          disabled && 'opacity-50 cursor-not-allowed',
          sizeClasses[size],
          className
        )}
      >
        {isListening ? (
          <MicOff className={cn(iconSizes[size])} />
        ) : (
          <Mic className={cn(iconSizes[size])} />
        )}
      </button>

      {/* Visual feedback when listening */}
      {isListening && (
        <span className="absolute -top-1 -right-1 flex h-3 w-3">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
          <span className="relative inline-flex rounded-full h-3 w-3 bg-red-500"></span>
        </span>
      )}

      {/* Error tooltip */}
      {error && (
        <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 px-2 py-1 text-xs text-white bg-red-500 rounded whitespace-nowrap z-50">
          {error}
          <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-red-500"></div>
        </div>
      )}
    </div>
  );
}

// Standalone wrapper component for use with any input field
interface SpeechInputWrapperProps {
  children: React.ReactNode;
  onTranscript: (transcript: string) => void;
  disabled?: boolean;
  buttonPosition?: 'left' | 'right';
  buttonSize?: 'sm' | 'md' | 'lg';
}

export function SpeechInputWrapper({
  children,
  onTranscript,
  disabled = false,
  buttonPosition = 'right',
  buttonSize = 'sm',
}: SpeechInputWrapperProps) {
  return (
    <div className="relative flex items-center gap-2">
      {buttonPosition === 'left' && (
        <SpeechToTextButton
          onTranscript={onTranscript}
          disabled={disabled}
          size={buttonSize}
        />
      )}
      <div className="flex-1">{children}</div>
      {buttonPosition === 'right' && (
        <SpeechToTextButton
          onTranscript={onTranscript}
          disabled={disabled}
          size={buttonSize}
        />
      )}
    </div>
  );
}
