// Randomised pass rhythm: 5-10 minutes between passes gives 6-12 passes/hour.
export const RHYTHM = Object.freeze({ minMinutes: 5, maxMinutes: 10, targetPassesPerHour: [6, 12] });

export function nextPassDelayMs({ minMinutes = RHYTHM.minMinutes, maxMinutes = RHYTHM.maxMinutes, random = Math.random } = {}) {
  if (!(minMinutes > 0) || !(maxMinutes >= minMinutes)) throw new Error('invalid rhythm range');
  const minutes = minMinutes + random() * (maxMinutes - minMinutes);
  return Math.round(minutes * 60_000);
}

export function nextPassAt(now = new Date(), options = {}) {
  return new Date(now.getTime() + nextPassDelayMs(options)).toISOString();
}

export function passesPerHourRange({ minMinutes = RHYTHM.minMinutes, maxMinutes = RHYTHM.maxMinutes } = {}) {
  return { min: Math.floor(60 / maxMinutes), max: Math.floor(60 / minMinutes) };
}
