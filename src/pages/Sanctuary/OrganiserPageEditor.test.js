import { takeDownMail } from './OrganiserPageEditor';

jest.mock('../../services/sanctuaryService', () => ({}));

describe('takeDownMail', () => {
  it('writes to the café, naming whose profile it is', () => {
    const href = takeDownMail('u-123');
    expect(href.startsWith('mailto:hello@consciouscafe.in?')).toBe(true);
    const q = new URLSearchParams(href.split('?')[1]);
    expect(q.get('subject')).toBe('Please take down my organiser profile');
    expect(q.get('body')).toBe('My profile: https://consciouscafe.in/sanctuary/hosts/u-123\n');
  });

  it('spells spaces as %20, not +, so mail apps show them as spaces', () => {
    expect(takeDownMail('u')).not.toMatch(/\+/);
  });
});
