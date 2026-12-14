/**
 * Conscious Sanctuary's Facilitator Agreement and Liability Release — the one
 * copy of its words. The legal page (/facilitator-agreement) and the pop-up an
 * organiser agrees to before their introduction is sent (HostPage.js) both read
 * it, so what someone agreed to is what the page shows.
 *
 * `version` is stored on their request (sanctuary_hosts.agreement_version, POS
 * migration 20261212100000; the database stamps the time). Changing the words
 * means a new version AND a new `updated` — never edit the text under an old
 * version, or the record no longer says what was agreed. Organisers who agreed
 * to an older version (or to none) are asked on their dashboard, and must agree
 * before they send a paid event for review (needsAgreement; they record it
 * through sanctuary_accept_agreement, POS migration 20261214100000).
 *
 * 2026-12-14: guests pay online for paid events. Section 1 says the Space takes
 * bookings and payment; section 6, Payments and payouts, is new (the owners'
 * decisions, 2026-12-14: the Space keeps 10% of the price, Razorpay's charge is
 * deducted, payment within 7 days after the Activity, full refunds).
 *
 * Section 7: the laws of India and Tamil Nadu, and the courts of Tamil Nadu (the
 * owners' choice, 2026-12-12) — not Pondicherry, unlike the Terms of Service.
 */
export const FACILITATOR_AGREEMENT = {
  version: '2026-12-14',
  updated: '14 December 2026',
  title: 'Facilitator Agreement and Liability Release',
  fullTitle: 'Conscious Sanctuary: Facilitator Agreement and Liability Release',
  sections: [
    {
      id: 'parties',
      title: 'Parties and role',
      paragraphs: [
        'This agreement is between Conscious Sanctuary (“the Space”) and the person signing below (“the Facilitator”), who will conduct a class, workshop, program or event of any kind, whether physical, creative or performance-based (“the Activities”), at the Space.',
        'The Space provides the venue and, for Activities with a price, takes bookings and payment from participants on the Facilitator’s behalf (see Payments and payouts). The Facilitator runs the Activities independently and is not an employee, partner or agent of the Space. Apart from taking bookings and payments, the Space has no relationship with the participants, who attend the Facilitator’s Activities.',
      ],
    },
    {
      id: 'responsibility',
      title: 'Responsibility of the Facilitator',
      paragraphs: [
        'The Facilitator is solely responsible for the content, instruction, conduct and safety of the Activities and of the participants attending them, and confirms they are qualified to conduct them. Before each participant takes part, the Facilitator will obtain their written acknowledgement of the risks and keep these records. The Facilitator is also advised to hold suitable liability insurance.',
      ],
    },
    {
      id: 'release',
      title: 'Release and indemnity',
      paragraphs: [
        'To the fullest extent permitted by law, the Facilitator releases Conscious Sanctuary, its owners, partners, staff and volunteers from all claims, losses and liabilities arising from the Activities, including injury, illness, death or loss of property suffered by the Facilitator, any participant or any other person. The Facilitator will also cover and hold the Space harmless against any claim, cost or expense (including reasonable legal fees) brought by a participant or third party in connection with the Activities.',
      ],
    },
    {
      id: 'premises',
      title: 'Use of the Space and emergencies',
      paragraphs: [
        'The Facilitator will use the premises with care, follow the house rules, leave the space clean and is responsible for any damage caused by them or their participants. In a medical emergency, the Facilitator will act immediately and may call emergency services. The Space is not responsible for any resulting medical costs.',
      ],
    },
    {
      id: 'media',
      title: 'Photography and media',
      paragraphs: [
        'The Facilitator consents to the Space taking photographs and videos during the Activities and using them for promotion, including on social media and its website. The Facilitator will inform participants of this and respect anyone who does not want to appear in such material.',
      ],
    },
    {
      id: 'payments',
      title: 'Payments and payouts',
      paragraphs: [
        'When an Activity has a price, participants reserve and pay for their places online on the Space’s website, and the Space collects the payment on the Facilitator’s behalf through its payment provider, Razorpay. The Facilitator sets the price per person. The Space adds the applicable tax (currently 5%) at checkout and accounts for it. The Facilitator will not ask participants who paid online for any further payment for the same place.',
        'For each place that is kept, the Space keeps 10% of the price (before tax) as its fee, and Razorpay’s charge for that payment is also deducted. The rest is owed to the Facilitator. The Space pays it by bank transfer or UPI within 7 days after the Activity, with a breakdown of what was paid and deducted. The Facilitator is responsible for any tax on what they are paid.',
        'A participant whose place is cancelled before the Activity begins, or who cannot be given a place, is refunded in full, tax included, and nothing is owed to the Facilitator for that place. If the Facilitator or the Space cancels an Activity, every participant who paid is refunded in full.',
      ],
    },
    {
      id: 'governing-law',
      title: 'Governing law and acknowledgement',
      paragraphs: [
        'This agreement is governed by the laws of India and the State of Tamil Nadu, and the courts of Tamil Nadu have jurisdiction over any dispute. If any part is found unenforceable, the rest remains in effect. The Facilitator has read and understood this agreement and signs it voluntarily.',
      ],
    },
  ],
};

/** An organiser who hasn't agreed to this version yet (an older one, or none on record). */
export function needsAgreement(host) {
  const v = host?.agreement_version;
  return !v || v < FACILITATOR_AGREEMENT.version;
}
