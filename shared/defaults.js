// Single source of truth for Polly's session config shape + defaults.
// The panel edits this; the orchestrator reads it. Kept plain so both sides share it.

export const defaultConfig = () => ({
  meeting: {
    startAt: null,          // epoch ms; set when the meeting/orchestrator starts
    lengthMin: 60,          // total meeting length (meeting shape)
    pollMinutes: [12, 25],  // minutes from start at which polls occur
  },
  breaks: {
    enabled: true,
    everyMin: 25,           // a break every N minutes
    lengthMin: 5,           // break length
  },
  notifications: {
    mode: 'manual',         // 'auto' fires on schedule | 'manual' waits for panel trigger
    headsUpLeadSec: 60,     // broadcast "poll soon" this many seconds before a poll (#7)
    nudgeLeadSec: 90,       // DM the speaker this many seconds before a poll (#2/#4/#9)
  },
  poll: {
    triggerMode: 'manual',  // 'auto' | 'manual'
    countdownSec: 15,       // visible countdown length (#8)
    answerMode: 'both',     // 'zoom' | 'webroom' | 'both'  (D2)
  },
  questions: {
    types: ['MCQ', 'TF', 'FITB'], // MCQ | TF (true/false) | FITB (fill-in-the-blank)
    perPoll: 3,
    difficulty: 'medium',        // easy | medium | hard
    provider: 'anthropic',       // anthropic | openai | google
    autoGenerate: true,          // generate into the queue automatically as transcript grows
    requireApproval: true,       // questions wait in the queue for host approval before use
  },
});

export const EVENT_KINDS = ['nudge', 'headsup', 'countdown', 'poll', 'break_start', 'break_end'];
export const QUESTION_TYPES = { MCQ: 'Multiple choice', TF: 'True / False', FITB: 'Fill in the blank' };
