/** Curated motivational quotes (public-domain / widely attributed). Picked deterministically per day. */
export const QUOTES: { text: string; author: string }[] = [
  { text: 'The secret of getting ahead is getting started.', author: 'Mark Twain' },
  { text: 'It always seems impossible until it is done.', author: 'Nelson Mandela' },
  { text: 'Well done is better than well said.', author: 'Benjamin Franklin' },
  { text: 'What you do today can improve all your tomorrows.', author: 'Ralph Marston' },
  { text: 'Act as if what you do makes a difference. It does.', author: 'William James' },
  { text: 'Small deeds done are better than great deeds planned.', author: 'Peter Marshall' },
  { text: 'Happiness is not something ready made. It comes from your own actions.', author: 'Dalai Lama' },
  { text: 'You are never too old to set another goal or to dream a new dream.', author: 'C. S. Lewis' },
  { text: 'Quality is not an act, it is a habit.', author: 'Aristotle' },
  { text: 'The best way to predict the future is to create it.', author: 'Peter Drucker' },
  { text: 'Start where you are. Use what you have. Do what you can.', author: 'Arthur Ashe' },
  { text: 'Do what you can, with what you have, where you are.', author: 'Theodore Roosevelt' },
  { text: 'In the middle of every difficulty lies opportunity.', author: 'Albert Einstein' },
  { text: 'Keep your face always toward the sunshine.', author: 'Walt Whitman' },
  { text: 'With the new day comes new strength and new thoughts.', author: 'Eleanor Roosevelt' },
  { text: 'Believe you can and you are halfway there.', author: 'Theodore Roosevelt' },
  { text: 'Little by little, one travels far.', author: 'J. R. R. Tolkien' },
  { text: 'The journey of a thousand miles begins with one step.', author: 'Lao Tzu' },
  { text: 'Dream big and dare to fail.', author: 'Norman Vaughan' },
  { text: 'Every moment is a fresh beginning.', author: 'T. S. Eliot' },
  { text: 'Nothing is impossible; the word itself says I’m possible.', author: 'Audrey Hepburn' },
  { text: 'Life is either a daring adventure or nothing at all.', author: 'Helen Keller' },
  { text: 'Turn your wounds into wisdom.', author: 'Oprah Winfrey' },
  { text: 'You miss 100% of the shots you don’t take.', author: 'Wayne Gretzky' },
  { text: 'Simplicity is the ultimate sophistication.', author: 'Leonardo da Vinci' },
  { text: 'Courage is grace under pressure.', author: 'Ernest Hemingway' },
  { text: 'Be so good they can’t ignore you.', author: 'Steve Martin' },
  { text: 'The harder I work, the luckier I get.', author: 'Samuel Goldwyn' },
  { text: 'Energy and persistence conquer all things.', author: 'Benjamin Franklin' },
  { text: 'Today is a good day to have a great day.', author: 'Unknown' },
  { text: 'Collect moments, not things.', author: 'Unknown' },
];

export function quoteForDate(date: string): { text: string; author: string } {
  let h = 0;
  for (const c of date) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return QUOTES[h % QUOTES.length]!;
}
