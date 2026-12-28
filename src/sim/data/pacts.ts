/** Pacts between two nations: how long a promise lasts, what trade brings, and the reasons computers give. */
export const PACTS = {
  /** Seconds that a pact is promised for. Ending it sooner costs the trade between these two for good. */
  promise: 300,
  /** Seconds between giving notice and the end, so that nobody is struck by a friend. */
  notice: 30,
  /** Seconds to answer an offer, and before the same one can be made again after a no. */
  answer: 60, again: 180,
  /** Every so many seconds each side sends the other a cart with this many goods. */
  every: 30, load: 15,
} as const;

/** Said by whoever offers, answers or ends a pact. `{them}` is the nation it is about, when it is about somebody else. */
export const PACT_REASONS = {
  // for a pact
  goods: 'Trade would fill both our stores',
  danger: '{them} grows too strong for either of us alone',
  clock: '{them} is about to win, and must be stopped',
  trust: 'You have kept your word',
  war: 'We want an end to this war',
  amber: 'Your amber speaks well for you',
  // against one
  'last-two': 'Only our two sides are left, and one must win',
  winning: 'You are about to win, and we will not help you',
  strong: 'You have grown too strong for our liking',
  broke: 'You broke your word to us before',
  spoils: 'Our army is winning this war',
  enough: 'We are at peace with enough nations already',
  'last-foe': 'Then nobody would be left for us to fight',
  near: 'You are the only rival near enough for us to fight',
  prey: 'Your land is worth more to us than your trade',
  early: 'We do not know you well enough for that',
  calm: 'We see no danger that calls for it',
} as const;
export type PactReason = keyof typeof PACT_REASONS;
