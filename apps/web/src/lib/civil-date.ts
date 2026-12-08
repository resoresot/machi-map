export function validDate(value: string | null): string | null {
  if (!value || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value ? value : null;
}

export function utcDate(value: string): Date {
  return new Date(`${value}T00:00:00Z`);
}

const japanDateFormat = new Intl.DateTimeFormat('ja-JP', {
  timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit',
});

export function japanDate(now = new Date()): string {
  return japanDateFormat.format(now).replaceAll('/', '-');
}

export function formatJaDate(value: string): string {
  const m = value.match(/^(\d{4})-0?(\d{1,2})-0?(\d{1,2})/);
  return m ? `${m[1]}年${m[2]}月${m[3]}日` : value;
}
