import { formatResponseTime } from './formatters.js';

const DATE_FORMATTER = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

const isIsoDate = (date) => {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T00:00:00.000Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
};

const chartPoint = (date, value, display) => ({
  date,
  label: DATE_FORMATTER.format(new Date(`${date}T00:00:00.000Z`)),
  value,
  display,
});

export function mapResponseTimeChart(daily = []) {
  return (Array.isArray(daily) ? daily : [])
    .filter((day) => day && isIsoDate(day.date))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-14)
    .map((day) => {
      const hasResponse = day.responseCount > 0 && Number.isFinite(day.avgResponseTimeMs);
      return chartPoint(
        day.date,
        hasResponse ? day.avgResponseTimeMs : null,
        hasResponse ? formatResponseTime(day.avgResponseTimeMs) : 'No response data'
      );
    });
}

export function mapIncidentsChart(daily = []) {
  return (Array.isArray(daily) ? daily : [])
    .filter((day) => day && isIsoDate(day.date) && Number.isFinite(day.count) && day.count >= 0)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-14)
    .map((day) => chartPoint(day.date, day.count, String(day.count)));
}
