// ============================================
// Vocation & Life Pathways — Discover question content (single source)
// ============================================
// Loaded by BOTH the mentee's Discover page and the mentor's journey
// review page. Ratings and picks are stored by POSITION (e.g. alive
// ratings {"0":4,"3":5}, environment picks {"2":"b"}), so the mentor view
// can only label answers correctly if it reads exactly these lists.
//
// Do NOT reorder or delete items once mentees have answered: that would
// silently relabel every saved answer. Add new items at the END only.
// Values and strengths/character are stored by text, so editing those
// strings orphans old answers (they'd still display, just not match).
//
// No side effects beyond defining window.VOCATION_DISCOVER.
window.VOCATION_DISCOVER = Object.freeze({
  ALIVE_STATEMENTS: Object.freeze([
    'I enjoy solving problems with a clear answer.',
    'I like making, fixing or improving physical things.',
    'I enjoy explaining difficult ideas to others.',
    'I like taking the lead when a group is stuck.',
    'I lose track of time when I’m deep in a creative project.',
    'I enjoy investigating how something actually works.',
  ]),
  STRENGTH_AREAS: Object.freeze([
    'Analytical reasoning', 'Numerical ability', 'Verbal communication', 'Spatial reasoning',
    'Practical / mechanical ability', 'Creativity', 'Scientific curiosity', 'Problem solving',
    'Organisation & attention to detail', 'Interpersonal sensitivity', 'Teaching / explaining',
    'Persuasion', 'Leadership', 'Entrepreneurship', 'Persistence', 'Craftsmanship',
    'Systems thinking', 'Technology confidence', 'Visual / design ability',
  ]),
  VALUE_ITEMS: Object.freeze([
    'Financial security', 'Helping others', 'Creativity', 'Intellectual challenge', 'Independence',
    'Stability', 'Flexibility', 'Family time', 'Leadership', 'Craftsmanship & mastery',
    'Community impact', 'Faithfulness / integrity', 'Lifelong learning',
  ]),
  ENVIRONMENT_PAIRS: Object.freeze([
    ['Indoors', 'Outdoors'], ['Desk-based', 'Physically active'], ['Predictable', 'Varied'],
    ['Structured', 'Autonomous'], ['Individual work', 'Team work'], ['Practical', 'Theoretical'],
    ['Leading', 'Supporting'], ['Fast-paced', 'Deep focus'],
  ]),
  HARD_THINGS: Object.freeze([
    'Years of formal study', 'Physical work', 'Early starts', 'Carrying real responsibility',
    'Living with uncertainty', 'Competition', 'Public speaking', 'Repeated practice to build mastery',
    'Long projects with delayed reward', 'Starting at the bottom and working up',
  ]),
  CHARACTER_QUALITIES: Object.freeze([
    'Reliability', 'Discipline', 'Courage', 'Patience', 'Humility', 'Honesty',
    'Teachability', 'Resilience', 'Initiative', 'Self-control', 'Compassion', 'Consistency',
  ]),
  SECTIONS: Object.freeze([
    { key: 'discover.alive', num: '01', title: 'What Makes Me Come Alive?', sub: 'Rate each statement from real experience — not who you think you ought to be.' },
    { key: 'discover.strengths', num: '02', title: 'Strengths & Evidence', sub: 'Self-report is a starting point, not proof. Attach real evidence where you can.' },
    { key: 'discover.nominees', num: '03', title: 'What Do Other People See In Me?', sub: 'Ask 2-3 trusted people, then record what you heard back.' },
    { key: 'discover.values', num: '04', title: 'Values', sub: 'Drag to rank what matters most to you right now — there are no wrong answers.' },
    { key: 'discover.environment', num: '05', title: 'Preferred Working Environment', sub: 'Slide toward whichever side feels closer to true for you.' },
    { key: 'discover.hard_things', num: '06', title: 'The Hard Things I Am Willing To Do', sub: 'Every meaningful path contains difficulty. What kind feels worth enduring?' },
    { key: 'discover.character', num: '07', title: 'Character & Formation', sub: 'What kind of person must I become to carry the future I want?' },
  ]),
});
