import { describe, expect, it } from 'vitest';
import { buildDigest, exportCutoff, isDigestTime, FILE_LIFETIME_SECONDS, exportFilePath, fileExpired } from './export-digest';

describe('export digest', () => {
  it('sends at 7 AM Eastern in winter', () => {
    expect(isDigestTime(new Date('2026-12-04T12:00:20Z'))).toBe(true);
    expect(isDigestTime(new Date('2026-12-04T11:00:20Z'))).toBe(false);
  });
  it('sends at 7 AM Eastern in summer', () => {
    expect(isDigestTime(new Date('2026-07-04T11:00:20Z'))).toBe(true);
    expect(isDigestTime(new Date('2026-07-04T12:00:20Z'))).toBe(false);
  });
  it('keeps ordinary files for three days from saving', () => {
    const created = '2026-12-01T12:00:00Z';
    expect(FILE_LIFETIME_SECONDS).toBe(259200);
    expect(fileExpired('sketch.png', created, Date.parse('2026-12-04T11:59:59Z'))).toBe(false);
    expect(fileExpired('sketch.png', created, Date.parse('2026-12-04T12:00:00Z'))).toBe(true);
  });
  it('keeps emailed copies until the three-day link expiry independently of original age', () => {
    const expiry = Date.parse('2026-12-07T12:00:00Z');
    const path = exportFilePath('owner/parcel/sketch.png', 'file-id', expiry);
    const name = path.split('/').pop() ?? '';
    expect(path).toBe(`owner/parcel/email-export-${expiry}-file-id.png`);
    expect(fileExpired(name, '2026-12-01T12:00:00Z', expiry - 1)).toBe(false);
    expect(fileExpired(name, '2026-12-01T12:00:00Z', expiry)).toBe(true);
  });
  it('sends nothing when there are no notes or files', () => {
    expect(buildDigest([], [])).toBeNull();
  });

  it('only exports items at least 24 hours old', () => {
    const now = Date.parse('2026-10-26T12:00:00Z');
    expect(exportCutoff(now)).toBe('2026-10-25T12:00:00.000Z');
  });

  it('groups all parcels into one digest', () => {
    const d = buildDigest(
      [{ parcel_id: 'A', parcel_address: '1 Main', body: 'n1', tags: null }, { parcel_id: 'B', parcel_address: null, body: 'n2', tags: ['Visited'] }],
      [{ parcel_id: 'A', name: 'photo.jpg', url: 'https://x' }],
    );
    expect(d).toHaveLength(2);
    expect(d?.[0]).toMatchObject({ parcelId: 'A', address: '1 Main', files: [{ name: 'photo.jpg' }] });
  });
});
