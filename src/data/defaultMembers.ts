import type { ChitConfig, ChitMember, RoundTargets } from '../types/chit';

export const DEFAULT_CONFIG: ChitConfig = {
  companyTitle: 'Chakkaravarthy Finance · Maharaaja Finance · Prince Finance',
  chitGroupName: 'Chakkaravarthy Finance · Maharaaja Finance · Prince Finance',
  soundEnabled: true,
};

export const DEFAULT_ROUND_TARGETS: RoundTargets = {
  prize: 4,
  consolation_non_comers: 7,
  consolation_present: 8,
  presentWheelLimit: 50,
};

const FIRST_NAMES = [
  'Arun', 'Priya', 'Karthik', 'Meenakshi', 'Vijay', 'Deepa', 'Suresh', 'Kavitha',
  'Ramesh', 'Anitha', 'Prakash', 'Nandini', 'Ganesh', 'Swathi', 'Harish', 'Revathi',
  'Bala', 'Divya', 'Manoj', 'Shalini', 'Senthil', 'Lakshmi', 'Dinesh', 'Keerthi',
  'Mohan', 'Vidya', 'Ashok', 'Pooja', 'Naveen', 'Sandhya', 'Rajesh', 'Preethi',
];

const LAST_INITIALS = [
  'K', 'R', 'S', 'M', 'V', 'N', 'P', 'B', 'A', 'T', 'G', 'L',
];

export function createDefault1400Members(): ChitMember[] {
  const list: ChitMember[] = [];
  for (let i = 1; i <= 1400; i++) {
    // ~85% Paid (~1,190), ~15% Not Paid (~210)
    const isUnpaid = i % 7 === 0 || i % 23 === 0;
    const paid = !isUnpaid;
    // Around ~70 paid members marked as Present (within 75 max consolation limit), rest Not Present
    const present = paid && i % 17 === 0;
    const first = FIRST_NAMES[(i * 7) % FIRST_NAMES.length];
    const last = LAST_INITIALS[(i * 3) % LAST_INITIALS.length];

    list.push({
      id: `pan-${i}`,
      chitNo: String(i),
      name: `${first} ${last}.`,
      paid,
      present,
      rawStatus: paid ? 'Paid' : i % 14 === 0 ? 'Pending' : 'Not Paid',
      amount: '₹10,000',
      excludedManually: false,
    });
  }
  return list;
}

export const DEFAULT_MEMBERS: ChitMember[] = createDefault1400Members();
