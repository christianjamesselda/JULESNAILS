export const cancellationReasons = [
  ['schedule', 'Schedule conflict'],
  ['mistake', 'Booked by mistake'],
  ['plans', 'My plans changed'],
  ['other', 'Other'],
];

export const cancellationReasonLimit = 500;
export const cancellationNoticeHours = 48;

export function cancellationDeadline(start) {
  return start - cancellationNoticeHours * 60 * 60 * 1000;
}

export function cancellationReasonText(reason, details) {
  if (reason === 'other') {
    const message = typeof details === 'string' ? details.trim() : '';
    return message && message.length <= cancellationReasonLimit ? message : '';
  }
  return cancellationReasons.find(([value]) => value === reason)?.[1] || '';
}
